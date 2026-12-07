/**
 * 上台展示用：查詢某一枚 GameLink NFT 的鏈上資料（ownerOf、tokenURI、locked、claimIdOf）。
 *
 * 用法（macOS / Linux，本機節點）：
 *   CONTRACT=0x... TOKEN_ID=1 npm run check:owner
 * Windows PowerShell：
 *   $env:CONTRACT="0x..."; $env:TOKEN_ID="1"; npm run check:owner
 * Sepolia（需先設定 blockchain/.env）：
 *   CONTRACT=0x... TOKEN_ID=1 npx hardhat run scripts/check-owner.ts --network sepolia
 */
import hre, { ethers } from "hardhat";

const EXPLORER_BY_CHAIN_ID: Record<string, string> = {
  "11155111": "https://sepolia.etherscan.io",
};

async function main(): Promise<void> {
  const contractInput = process.env.CONTRACT?.trim();
  const tokenIdInput = process.env.TOKEN_ID?.trim();
  if (!contractInput || !ethers.isAddress(contractInput)) {
    throw new Error("請用環境變數 CONTRACT 指定合約地址，例如：CONTRACT=0x... TOKEN_ID=1 npm run check:owner");
  }
  if (!tokenIdInput || !/^\d+$/.test(tokenIdInput)) {
    throw new Error("請用環境變數 TOKEN_ID 指定 tokenId（正整數，從 1 開始）。");
  }
  const address = ethers.getAddress(contractInput);
  const tokenId = BigInt(tokenIdInput);
  const { chainId } = await ethers.provider.getNetwork();

  if ((await ethers.provider.getCode(address)) === "0x") {
    throw new Error(
      `${hre.network.name}（chainId ${chainId}）上的 ${address} 沒有合約程式碼。` +
        "若曾重新啟動 npm run node，本機鏈已清空，請重新部署。",
    );
  }

  // 兩份合約共用同一個抽象基底，以基底 ABI 查詢即可
  const nft = await ethers.getContractAt("GameLinkSoulbound721", address);
  const [name, symbol, totalMinted] = await Promise.all([nft.name(), nft.symbol(), nft.totalMinted()]);

  console.log(`網路：${hre.network.name}（chainId ${chainId}）`);
  console.log(`合約：${name}（${symbol}）${address}`);
  console.log(`totalMinted：${totalMinted}`);

  // 合約沒有 burn，因此 tokenId 1..totalMinted 必定存在
  if (tokenId === 0n || tokenId > totalMinted) {
    console.error(`tokenId ${tokenId} 不存在（tokenId 從 1 開始，目前最大為 ${totalMinted}）。`);
    process.exitCode = 1;
    return;
  }

  const [owner, tokenURI, isLocked, claimId] = await Promise.all([
    nft.ownerOf(tokenId),
    nft.tokenURI(tokenId),
    nft.locked(tokenId),
    nft.claimIdOf(tokenId),
  ]);
  const tokenIdFromClaim = await nft.tokenIdForClaim(claimId);

  console.log(`tokenId：${tokenId}`);
  console.log(`ownerOf：${owner}`);
  console.log(`tokenURI：${tokenURI}`);
  console.log(`locked（ERC-5192）：${isLocked}`);
  console.log(`claimIdOf：${claimId}`);
  console.log(
    `tokenIdForClaim(claimId)：${tokenIdFromClaim}${tokenIdFromClaim === tokenId ? "（與 tokenId 一致）" : "（不一致！）"}`,
  );

  const explorer = EXPLORER_BY_CHAIN_ID[chainId.toString()];
  console.log(
    explorer ? `區塊瀏覽器：${explorer}/nft/${address}/${tokenId}` : "區塊瀏覽器：本機鏈沒有區塊瀏覽器（不提供連結）",
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
