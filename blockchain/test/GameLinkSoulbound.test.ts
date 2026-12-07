import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { expect } from "chai";
import { Interface, ZeroAddress, ZeroHash, id } from "ethers";
import { artifacts, ethers } from "hardhat";

import type { GameLinkCollectibles, GameLinkMembership } from "../typechain-types";

type SoulboundToken = GameLinkMembership | GameLinkCollectibles;

// 測試用 opaque claimId：任意非零 bytes32，不含任何個資（這裡用固定字串的 keccak256 以便重現）
const CLAIM_A = id("gamelink-test:claim-a");
const CLAIM_B = id("gamelink-test:claim-b");
const CLAIM_C = id("gamelink-test:claim-c");
const URI_A = "ipfs://gamelink-test/metadata/a.json";
const URI_B = "ipfs://gamelink-test/metadata/b.json";
const URI_C = "ipfs://gamelink-test/metadata/c.json";

const SUPPORTED_INTERFACES = {
  "ERC-165": "0x01ffc9a7",
  "ERC-721": "0x80ac58cd",
  "ERC-721 Metadata": "0x5b5e139f",
  AccessControl: "0x7965db0b",
  "ERC-4906": "0x49064906",
  "ERC-5192": "0xb45a3c0e",
} as const;

// Next.js 後端以 ethers human-readable ABI 呼叫合約；此清單必須與編譯後的 ABI 完全相容
const BACKEND_SHARED_ABI = [
  "function MINTER_ROLE() view returns (bytes32)",
  "function mint(bytes32 claimId, address to, string uri) returns (uint256 tokenId)",
  "function tokenIdForClaim(bytes32 claimId) view returns (uint256)",
  "function claimIdOf(uint256 tokenId) view returns (bytes32)",
  "function locked(uint256 tokenId) view returns (bool)",
  "function totalMinted() view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function balanceOf(address owner) view returns (uint256)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function supportsInterface(bytes4 interfaceId) view returns (bool)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "event ClaimMinted(bytes32 indexed claimId, address indexed to, uint256 indexed tokenId)",
  "event Locked(uint256 tokenId)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  "error ZeroAddress()",
  "error InvalidClaimId()",
  "error EmptyTokenURI()",
  "error ClaimAlreadyUsed(bytes32 claimId, uint256 tokenId)",
  "error SoulboundTokenNonTransferable(uint256 tokenId)",
  "error ApprovalsDisabled()",
  "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721InvalidReceiver(address receiver)",
  "error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)",
] as const;
const BACKEND_MEMBERSHIP_ABI = [...BACKEND_SHARED_ABI, "error MembershipAlreadyOwned(address wallet)"] as const;

async function deployFixture() {
  const [admin, minter, alice, bob, outsider] = await ethers.getSigners();
  const membership = await ethers.deployContract("GameLinkMembership", [admin.address, minter.address]);
  const collectibles = await ethers.deployContract("GameLinkCollectibles", [admin.address, minter.address]);
  await Promise.all([membership.waitForDeployment(), collectibles.waitForDeployment()]);
  const MINTER_ROLE = await membership.MINTER_ROLE();
  const DEFAULT_ADMIN_ROLE = await membership.DEFAULT_ADMIN_ROLE();
  return { membership, collectibles, admin, minter, alice, bob, outsider, MINTER_ROLE, DEFAULT_ADMIN_ROLE };
}

/** 兩份合約各以 CLAIM_A 鑄造 tokenId 1 給 alice。 */
async function mintedFixture() {
  const fixture = await deployFixture();
  const { membership, collectibles, minter, alice } = fixture;
  await membership.connect(minter).mint(CLAIM_A, alice.address, URI_A);
  await collectibles.connect(minter).mint(CLAIM_A, alice.address, URI_A);
  return fixture;
}

type Fixture = Awaited<ReturnType<typeof deployFixture>>;

interface Variant {
  contractName: "GameLinkMembership" | "GameLinkCollectibles";
  tokenName: string;
  symbol: string;
  backendAbi: readonly string[];
  pick: (fixture: Fixture) => SoulboundToken;
}

const VARIANTS: readonly Variant[] = [
  {
    contractName: "GameLinkMembership",
    tokenName: "GameLink Membership",
    symbol: "GLMEM",
    backendAbi: BACKEND_MEMBERSHIP_ABI,
    pick: (fixture) => fixture.membership,
  },
  {
    contractName: "GameLinkCollectibles",
    tokenName: "GameLink Collectibles",
    symbol: "GLCOL",
    backendAbi: BACKEND_SHARED_ABI,
    pick: (fixture) => fixture.collectibles,
  },
];

describe("GameLink Soulbound NFT 合約", function () {
  for (const variant of VARIANTS) {
    describe(`${variant.contractName}（共用 Soulbound 行為）`, function () {
      async function setup() {
        const fixture = await loadFixture(deployFixture);
        return { ...fixture, token: variant.pick(fixture) };
      }

      async function setupMinted() {
        const fixture = await loadFixture(mintedFixture);
        return { ...fixture, token: variant.pick(fixture) };
      }

      describe("部署與角色", function () {
        it("name、symbol 正確，totalMinted 從 0 開始", async function () {
          const { token } = await setup();
          expect(await token.name()).to.equal(variant.tokenName);
          expect(await token.symbol()).to.equal(variant.symbol);
          expect(await token.totalMinted()).to.equal(0n);
        });

        it("admin 取得 DEFAULT_ADMIN_ROLE、minter 取得 MINTER_ROLE，且互不重疊", async function () {
          const { token, admin, minter, MINTER_ROLE, DEFAULT_ADMIN_ROLE } = await setup();
          expect(MINTER_ROLE).to.equal(id("MINTER_ROLE"));
          expect(DEFAULT_ADMIN_ROLE).to.equal(ZeroHash);
          expect(await token.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.equal(true);
          expect(await token.hasRole(MINTER_ROLE, minter.address)).to.equal(true);
          expect(await token.hasRole(MINTER_ROLE, admin.address)).to.equal(false);
          expect(await token.hasRole(DEFAULT_ADMIN_ROLE, minter.address)).to.equal(false);
          expect(await token.getRoleAdmin(MINTER_ROLE)).to.equal(DEFAULT_ADMIN_ROLE);
        });

        it("建構子拒絕零地址的 admin 或 minter（ZeroAddress）", async function () {
          const { admin, minter } = await setup();
          const factory = await ethers.getContractFactory(variant.contractName);
          await expect(factory.deploy(ZeroAddress, minter.address)).to.be.revertedWithCustomError(
            factory,
            "ZeroAddress",
          );
          await expect(factory.deploy(admin.address, ZeroAddress)).to.be.revertedWithCustomError(
            factory,
            "ZeroAddress",
          );
        });
      });

      describe("鑄造", function () {
        it("minter 鑄造後 ownerOf / tokenURI / balanceOf / tokenIdForClaim / claimIdOf / locked / totalMinted 正確，tokenId 從 1 開始", async function () {
          const { token, minter, alice, bob } = await setup();
          expect(await token.tokenIdForClaim(CLAIM_A)).to.equal(0n);
          expect(await token.connect(minter).mint.staticCall(CLAIM_A, alice.address, URI_A)).to.equal(1n);

          await token.connect(minter).mint(CLAIM_A, alice.address, URI_A);
          expect(await token.ownerOf(1n)).to.equal(alice.address);
          expect(await token.tokenURI(1n)).to.equal(URI_A);
          expect(await token.balanceOf(alice.address)).to.equal(1n);
          expect(await token.tokenIdForClaim(CLAIM_A)).to.equal(1n);
          expect(await token.claimIdOf(1n)).to.equal(CLAIM_A);
          expect(await token.locked(1n)).to.equal(true);
          expect(await token.totalMinted()).to.equal(1n);

          expect(await token.connect(minter).mint.staticCall(CLAIM_B, bob.address, URI_B)).to.equal(2n);
          await token.connect(minter).mint(CLAIM_B, bob.address, URI_B);
          expect(await token.ownerOf(2n)).to.equal(bob.address);
          expect(await token.tokenURI(2n)).to.equal(URI_B);
          expect(await token.tokenIdForClaim(CLAIM_B)).to.equal(2n);
          expect(await token.claimIdOf(2n)).to.equal(CLAIM_B);
          expect(await token.locked(2n)).to.equal(true);
          expect(await token.totalMinted()).to.equal(2n);
        });

        it("發出 ClaimMinted、Locked（ERC-5192）、Transfer 與 MetadataUpdate（ERC-4906）事件，且不發出 Unlocked", async function () {
          const { token, minter, alice } = await setup();
          const tx = await token.connect(minter).mint(CLAIM_A, alice.address, URI_A);
          await expect(tx).to.emit(token, "ClaimMinted").withArgs(CLAIM_A, alice.address, 1n);
          await expect(tx).to.emit(token, "Locked").withArgs(1n);
          await expect(tx).to.emit(token, "Transfer").withArgs(ZeroAddress, alice.address, 1n);
          await expect(tx).to.emit(token, "MetadataUpdate").withArgs(1n);
          await expect(tx).not.to.emit(token, "Unlocked");
        });

        it("沒有 MINTER_ROLE 的帳戶（含 admin 與一般玩家）鑄造會 revert AccessControlUnauthorizedAccount", async function () {
          const { token, admin, alice, outsider, MINTER_ROLE } = await setup();
          for (const caller of [outsider, admin, alice]) {
            await expect(token.connect(caller).mint(CLAIM_A, alice.address, URI_A))
              .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount")
              .withArgs(caller.address, MINTER_ROLE);
          }
          expect(await token.totalMinted()).to.equal(0n);
        });

        it("重複 claimId（同一收件人）會 revert ClaimAlreadyUsed", async function () {
          const { token, minter, alice } = await setupMinted();
          await expect(token.connect(minter).mint(CLAIM_A, alice.address, URI_B))
            .to.be.revertedWithCustomError(token, "ClaimAlreadyUsed")
            .withArgs(CLAIM_A, 1n);
          expect(await token.balanceOf(alice.address)).to.equal(1n);
          expect(await token.totalMinted()).to.equal(1n);
        });

        it("重複 claimId（不同收件人）會 revert ClaimAlreadyUsed", async function () {
          const { token, minter, bob } = await setupMinted();
          await expect(token.connect(minter).mint(CLAIM_A, bob.address, URI_B))
            .to.be.revertedWithCustomError(token, "ClaimAlreadyUsed")
            .withArgs(CLAIM_A, 1n);
          expect(await token.balanceOf(bob.address)).to.equal(0n);
          expect(await token.totalMinted()).to.equal(1n);
        });

        it("claimId 為 bytes32(0) 會 revert InvalidClaimId", async function () {
          const { token, minter, alice } = await setup();
          await expect(token.connect(minter).mint(ZeroHash, alice.address, URI_A)).to.be.revertedWithCustomError(
            token,
            "InvalidClaimId",
          );
        });

        it("tokenURI 為空字串會 revert EmptyTokenURI", async function () {
          const { token, minter, alice } = await setup();
          await expect(token.connect(minter).mint(CLAIM_A, alice.address, "")).to.be.revertedWithCustomError(
            token,
            "EmptyTokenURI",
          );
        });

        it("收件地址為零地址會 revert ERC721InvalidReceiver", async function () {
          const { token, minter } = await setup();
          await expect(token.connect(minter).mint(CLAIM_A, ZeroAddress, URI_A))
            .to.be.revertedWithCustomError(token, "ERC721InvalidReceiver")
            .withArgs(ZeroAddress);
        });

        it("收件者為未實作 IERC721Receiver 的合約時 revert（_safeMint 檢查），且不留下任何狀態", async function () {
          const { token, minter } = await setup();
          const nonReceiver = await token.getAddress(); // 合約本身沒有 onERC721Received
          await expect(token.connect(minter).mint(CLAIM_A, nonReceiver, URI_A))
            .to.be.revertedWithCustomError(token, "ERC721InvalidReceiver")
            .withArgs(nonReceiver);
          expect(await token.tokenIdForClaim(CLAIM_A)).to.equal(0n);
          expect(await token.totalMinted()).to.equal(0n);
        });

        it("claimId 對應在 onERC721Received 回呼前已寫入；回呼中以同一 claimId 重入鑄造會失敗", async function () {
          const { token, admin, minter, MINTER_ROLE } = await setup();
          const receiver = await ethers.deployContract("ClaimObserverReceiver", [CLAIM_A, true]);
          const receiverAddress = await receiver.getAddress();
          // 讓接收合約也具備 MINTER_ROLE，才能真正測到「重入 mint」，而不是權限錯誤
          await token.connect(admin).grantRole(MINTER_ROLE, receiverAddress);

          await expect(token.connect(minter).mint(CLAIM_A, receiverAddress, URI_A))
            .to.emit(token, "ClaimMinted")
            .withArgs(CLAIM_A, receiverAddress, 1n);

          expect(await receiver.callbackCount()).to.equal(1n);
          expect(await receiver.observedTokenIdForClaim()).to.equal(1n);
          expect(await receiver.reentryAttempted()).to.equal(true);
          expect(await receiver.reentrySucceeded()).to.equal(false);
          expect(await receiver.reentryRevertData()).to.equal(
            token.interface.encodeErrorResult("ClaimAlreadyUsed", [CLAIM_A, 1n]),
          );
          expect(await token.ownerOf(1n)).to.equal(receiverAddress);
          expect(await token.totalMinted()).to.equal(1n);
        });
      });

      describe("不可轉讓（Soulbound）", function () {
        it("擁有者呼叫 transferFrom 會 revert SoulboundTokenNonTransferable", async function () {
          const { token, alice, bob } = await setupMinted();
          await expect(token.connect(alice).transferFrom(alice.address, bob.address, 1n))
            .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
            .withArgs(1n);
        });

        it("擁有者呼叫 safeTransferFrom(address,address,uint256) 會 revert SoulboundTokenNonTransferable", async function () {
          const { token, alice, bob } = await setupMinted();
          await expect(
            token.connect(alice)["safeTransferFrom(address,address,uint256)"](alice.address, bob.address, 1n),
          )
            .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
            .withArgs(1n);
        });

        it("擁有者呼叫 safeTransferFrom(address,address,uint256,bytes) 會 revert SoulboundTokenNonTransferable", async function () {
          const { token, alice, bob } = await setupMinted();
          await expect(
            token
              .connect(alice)
              ["safeTransferFrom(address,address,uint256,bytes)"](alice.address, bob.address, 1n, "0x1234"),
          )
            .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
            .withArgs(1n);
        });

        it("admin、minter 與其他帳戶也無法轉移，持有狀態維持不變", async function () {
          const { token, admin, minter, outsider, alice, bob } = await setupMinted();
          for (const caller of [admin, minter, outsider]) {
            await expect(token.connect(caller).transferFrom(alice.address, bob.address, 1n))
              .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
              .withArgs(1n);
            await expect(
              token.connect(caller)["safeTransferFrom(address,address,uint256)"](alice.address, bob.address, 1n),
            )
              .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
              .withArgs(1n);
            await expect(
              token
                .connect(caller)
                ["safeTransferFrom(address,address,uint256,bytes)"](alice.address, bob.address, 1n, "0x"),
            )
              .to.be.revertedWithCustomError(token, "SoulboundTokenNonTransferable")
              .withArgs(1n);
          }
          expect(await token.ownerOf(1n)).to.equal(alice.address);
          expect(await token.balanceOf(alice.address)).to.equal(1n);
          expect(await token.balanceOf(bob.address)).to.equal(0n);
          expect(await token.locked(1n)).to.equal(true);
        });

        it("approve 與 setApprovalForAll 會 revert ApprovalsDisabled", async function () {
          const { token, alice, bob } = await setupMinted();
          await expect(token.connect(alice).approve(bob.address, 1n)).to.be.revertedWithCustomError(
            token,
            "ApprovalsDisabled",
          );
          await expect(token.connect(alice).setApprovalForAll(bob.address, true)).to.be.revertedWithCustomError(
            token,
            "ApprovalsDisabled",
          );
          await expect(token.connect(alice).setApprovalForAll(bob.address, false)).to.be.revertedWithCustomError(
            token,
            "ApprovalsDisabled",
          );
          expect(await token.getApproved(1n)).to.equal(ZeroAddress);
          expect(await token.isApprovedForAll(alice.address, bob.address)).to.equal(false);
        });

        it("合約不提供任何 burn 函式", async function () {
          const { token } = await setup();
          const functionNames: string[] = [];
          (token.interface as Interface).forEachFunction((fragment) => functionNames.push(fragment.name));
          expect(functionNames).to.include("mint");
          expect(functionNames.filter((name) => name.toLowerCase().includes("burn"))).to.deep.equal([]);
        });
      });

      describe("查詢不存在的代幣", function () {
        it("locked / claimIdOf / ownerOf / tokenURI 對不存在的 tokenId 會 revert ERC721NonexistentToken", async function () {
          const { token } = await setupMinted();
          for (const tokenId of [0n, 2n, 999n]) {
            await expect(token.locked(tokenId))
              .to.be.revertedWithCustomError(token, "ERC721NonexistentToken")
              .withArgs(tokenId);
            await expect(token.claimIdOf(tokenId))
              .to.be.revertedWithCustomError(token, "ERC721NonexistentToken")
              .withArgs(tokenId);
            await expect(token.ownerOf(tokenId))
              .to.be.revertedWithCustomError(token, "ERC721NonexistentToken")
              .withArgs(tokenId);
            await expect(token.tokenURI(tokenId))
              .to.be.revertedWithCustomError(token, "ERC721NonexistentToken")
              .withArgs(tokenId);
          }
        });

        it("未使用過的 claimId 查詢 tokenIdForClaim 回傳 0", async function () {
          const { token } = await setupMinted();
          expect(await token.tokenIdForClaim(CLAIM_B)).to.equal(0n);
          expect(await token.tokenIdForClaim(ZeroHash)).to.equal(0n);
        });
      });

      describe("ERC-165 supportsInterface", function () {
        it("支援 ERC-165、ERC-721、ERC-721 Metadata、AccessControl、ERC-4906 與 ERC-5192", async function () {
          const { token } = await setup();
          for (const [label, interfaceId] of Object.entries(SUPPORTED_INTERFACES)) {
            expect(await token.supportsInterface(interfaceId), `${label} ${interfaceId}`).to.equal(true);
          }
        });

        it("不支援 0xffffffff 與未實作的 ERC-721 Enumerable（0x780e9d63）", async function () {
          const { token } = await setup();
          expect(await token.supportsInterface("0xffffffff")).to.equal(false);
          expect(await token.supportsInterface("0x780e9d63")).to.equal(false);
        });
      });

      describe("角色管理", function () {
        it("admin 可授予與撤銷 MINTER_ROLE；被撤銷的 minter 不能再鑄造", async function () {
          const { token, admin, alice, bob, outsider, MINTER_ROLE } = await setup();
          await expect(token.connect(admin).grantRole(MINTER_ROLE, bob.address))
            .to.emit(token, "RoleGranted")
            .withArgs(MINTER_ROLE, bob.address, admin.address);
          await expect(token.connect(bob).mint(CLAIM_A, alice.address, URI_A))
            .to.emit(token, "ClaimMinted")
            .withArgs(CLAIM_A, alice.address, 1n);

          await expect(token.connect(admin).revokeRole(MINTER_ROLE, bob.address))
            .to.emit(token, "RoleRevoked")
            .withArgs(MINTER_ROLE, bob.address, admin.address);
          expect(await token.hasRole(MINTER_ROLE, bob.address)).to.equal(false);
          await expect(token.connect(bob).mint(CLAIM_B, outsider.address, URI_B))
            .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount")
            .withArgs(bob.address, MINTER_ROLE);
          expect(await token.totalMinted()).to.equal(1n);
        });

        it("非 admin（包含 minter）不能授予或撤銷角色", async function () {
          const { token, minter, outsider, MINTER_ROLE, DEFAULT_ADMIN_ROLE } = await setup();
          await expect(token.connect(outsider).grantRole(MINTER_ROLE, outsider.address))
            .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount")
            .withArgs(outsider.address, DEFAULT_ADMIN_ROLE);
          await expect(token.connect(minter).grantRole(MINTER_ROLE, outsider.address))
            .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount")
            .withArgs(minter.address, DEFAULT_ADMIN_ROLE);
          await expect(token.connect(outsider).revokeRole(MINTER_ROLE, minter.address))
            .to.be.revertedWithCustomError(token, "AccessControlUnauthorizedAccount")
            .withArgs(outsider.address, DEFAULT_ADMIN_ROLE);
          expect(await token.hasRole(MINTER_ROLE, minter.address)).to.equal(true);
        });
      });

      describe("後端 human-readable ABI 相容性", function () {
        it("編譯後 ABI 含後端使用的全部函式、事件與錯誤（型別、可變性、indexed 一致）", async function () {
          const { abi } = await artifacts.readArtifact(variant.contractName);
          const compiled = new Interface(abi);
          const expected = new Interface(variant.backendAbi);

          expected.forEachFunction((fragment) => {
            const actual = compiled.getFunction(fragment.selector);
            expect(actual?.format("minimal"), fragment.format("full")).to.equal(fragment.format("minimal"));
          });
          expected.forEachEvent((fragment) => {
            const actual = compiled.getEvent(fragment.topicHash);
            expect(actual?.format("minimal"), fragment.format("full")).to.equal(fragment.format("minimal"));
          });
          expected.forEachError((fragment) => {
            const actual = compiled.getError(fragment.selector);
            expect(actual?.format("minimal"), fragment.format("full")).to.equal(fragment.format("minimal"));
          });

          const hasMembershipError = compiled.getError("MembershipAlreadyOwned") !== null;
          expect(hasMembershipError).to.equal(variant.contractName === "GameLinkMembership");
        });
      });
    });
  }

  describe("GameLinkMembership：每個錢包最多一張會員卡", function () {
    it("同一錢包以不同 claimId 再鑄造第二張會 revert MembershipAlreadyOwned", async function () {
      const { membership, minter, alice } = await loadFixture(mintedFixture);
      await expect(membership.connect(minter).mint(CLAIM_B, alice.address, URI_B))
        .to.be.revertedWithCustomError(membership, "MembershipAlreadyOwned")
        .withArgs(alice.address);
      expect(await membership.balanceOf(alice.address)).to.equal(1n);
      expect(await membership.tokenIdForClaim(CLAIM_B)).to.equal(0n);
      expect(await membership.totalMinted()).to.equal(1n);
    });

    it("不同錢包各自可以取得一張會員卡", async function () {
      const { membership, minter, alice, bob } = await loadFixture(mintedFixture);
      await expect(membership.connect(minter).mint(CLAIM_B, bob.address, URI_B))
        .to.emit(membership, "ClaimMinted")
        .withArgs(CLAIM_B, bob.address, 2n);
      expect(await membership.balanceOf(alice.address)).to.equal(1n);
      expect(await membership.balanceOf(bob.address)).to.equal(1n);
      expect(await membership.totalMinted()).to.equal(2n);
    });
  });

  describe("GameLinkCollectibles：同一錢包可持有多枚", function () {
    it("同一錢包以不同 claimId 取得多枚收藏品，tokenId 依序遞增", async function () {
      const { collectibles, minter, alice } = await loadFixture(mintedFixture);
      await collectibles.connect(minter).mint(CLAIM_B, alice.address, URI_B);
      await collectibles.connect(minter).mint(CLAIM_C, alice.address, URI_C);

      expect(await collectibles.balanceOf(alice.address)).to.equal(3n);
      expect(await collectibles.totalMinted()).to.equal(3n);
      const expected = [
        [1n, CLAIM_A, URI_A],
        [2n, CLAIM_B, URI_B],
        [3n, CLAIM_C, URI_C],
      ] as const;
      for (const [tokenId, claimId, uri] of expected) {
        expect(await collectibles.ownerOf(tokenId)).to.equal(alice.address);
        expect(await collectibles.claimIdOf(tokenId)).to.equal(claimId);
        expect(await collectibles.tokenIdForClaim(claimId)).to.equal(tokenId);
        expect(await collectibles.tokenURI(tokenId)).to.equal(uri);
        expect(await collectibles.locked(tokenId)).to.equal(true);
      }
    });
  });

  describe("兩份合約彼此獨立", function () {
    it("claimId 唯一性以單一合約為範圍；兩份合約的 tokenId 各自從 1 開始", async function () {
      const { membership, collectibles, alice } = await loadFixture(mintedFixture);
      expect(await membership.tokenIdForClaim(CLAIM_A)).to.equal(1n);
      expect(await collectibles.tokenIdForClaim(CLAIM_A)).to.equal(1n);
      expect(await membership.ownerOf(1n)).to.equal(alice.address);
      expect(await collectibles.ownerOf(1n)).to.equal(alice.address);
    });
  });

  it("ERC-5192 介面 ID 0xb45a3c0e 等於 locked(uint256) 的 selector", function () {
    const erc5192 = new Interface(["function locked(uint256 tokenId) view returns (bool)"]);
    expect(erc5192.getFunction("locked")?.selector).to.equal(SUPPORTED_INTERFACES["ERC-5192"]);
  });
});
