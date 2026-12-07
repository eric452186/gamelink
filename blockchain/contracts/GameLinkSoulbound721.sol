// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

import {IERC5192} from "./interfaces/IERC5192.sol";

/**
 * @title GameLinkSoulbound721
 * @notice GameLink 會員卡與收藏品共用的「不可轉讓（Soulbound）」ERC-721 抽象基底合約。
 * @dev 設計重點：
 *  - ERC-721 本體使用 OpenZeppelin（ERC721 + ERC721URIStorage + AccessControl），不手寫 ERC-721。
 *  - 只有 MINTER_ROLE（後端受控的 minter 測試錢包）能鑄造；DEFAULT_ADMIN_ROLE 負責授予 / 撤銷角色。
 *  - 每次鑄造必須帶入後端產生、不含個資的 opaque `claimId`（bytes32）。同一份合約內一個 claimId
 *    只能鑄造一次，後端可用 `tokenIdForClaim` 與 `ClaimMinted` 事件安全地重試與核對（reconcile）。
 *  - 代幣一經鑄造即永久鎖定：任何轉移或銷毀都會 revert，approve / setApprovalForAll 也被停用；
 *    合約完全不提供 burn。完整實作 ERC-5192（鑄造時發出 Locked、`locked()`、介面 ID 0xb45a3c0e）。
 *  - tokenId 從 1 開始遞增；`tokenIdForClaim` 回傳 0 代表該 claimId 尚未鑄造。
 *  - 鏈上不存放任何 email、姓名、積分、消費等 CRM 個資；會員等級與權益以資料庫為準。
 */
abstract contract GameLinkSoulbound721 is ERC721, ERC721URIStorage, AccessControl, IERC5192 {
    /// @notice 鑄造權限角色。
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @dev 最後一個已鑄造的 tokenId；因為沒有 burn，也等於累計鑄造數量。
    uint256 private _lastTokenId;

    /// @dev claimId => tokenId（0 代表尚未鑄造）。
    mapping(bytes32 claimId => uint256 tokenId) private _tokenIdByClaim;

    /// @dev tokenId => claimId。
    mapping(uint256 tokenId => bytes32 claimId) private _claimIdByToken;

    /// @notice 每次成功鑄造時觸發，三個欄位皆為 indexed，供後端依 claimId / 收件地址 / tokenId 查詢與核對。
    event ClaimMinted(bytes32 indexed claimId, address indexed to, uint256 indexed tokenId);

    /// @notice 建構子的 admin 或 minter 為零地址。
    error ZeroAddress();
    /// @notice claimId 不可為 bytes32(0)。
    error InvalidClaimId();
    /// @notice tokenURI 不可為空字串。
    error EmptyTokenURI();
    /// @notice 此 claimId 已鑄造過（附上既有的 tokenId，方便後端核對）。
    error ClaimAlreadyUsed(bytes32 claimId, uint256 tokenId);
    /// @notice Soulbound 代幣不可轉移或銷毀。
    error SoulboundTokenNonTransferable(uint256 tokenId);
    /// @notice Soulbound 代幣不開放 approve / setApprovalForAll。
    error ApprovalsDisabled();

    /**
     * @param name_ ERC-721 名稱
     * @param symbol_ ERC-721 代號
     * @param admin 取得 DEFAULT_ADMIN_ROLE 的地址（可授予 / 撤銷 MINTER_ROLE）
     * @param minter 取得 MINTER_ROLE 的地址（Next.js 後端使用的 minter 錢包）
     */
    constructor(string memory name_, string memory symbol_, address admin, address minter) ERC721(name_, symbol_) {
        if (admin == address(0) || minter == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MINTER_ROLE, minter);
    }

    // ---------------------------------------------------------------------
    // 鑄造
    // ---------------------------------------------------------------------

    /**
     * @notice 依後端核發的資格（claimId）鑄造一枚鎖定的代幣給 `to`。
     * @dev 遵循 checks-effects-interactions：claimId <-> tokenId 對應在 `_safeMint` 的
     *      `onERC721Received` 外部回呼之前就已寫入，因此回呼期間（即使重入）也無法重複使用同一個 claimId。
     * @param claimId 後端產生的 opaque 資格 ID（不可含 email / 姓名等個資，不可為 0）
     * @param to 收件錢包地址（若為合約，必須實作 IERC721Receiver）
     * @param uri 代幣 metadata URI（不可為空；鑄造後不可修改）
     * @return tokenId 新鑄造的 tokenId（從 1 開始）
     */
    function mint(
        bytes32 claimId,
        address to,
        string calldata uri
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {
        // Checks
        if (claimId == bytes32(0)) revert InvalidClaimId();
        if (to == address(0)) revert ERC721InvalidReceiver(address(0));
        if (bytes(uri).length == 0) revert EmptyTokenURI();
        uint256 existingTokenId = _tokenIdByClaim[claimId];
        if (existingTokenId != 0) revert ClaimAlreadyUsed(claimId, existingTokenId);
        _validateRecipient(to);

        // Effects：先記錄 claimId <-> tokenId，再進行任何外部呼叫
        tokenId = ++_lastTokenId;
        _tokenIdByClaim[claimId] = tokenId;
        _claimIdByToken[tokenId] = claimId;

        // Interactions：收件者若為合約，_safeMint 會呼叫其 onERC721Received
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri); // 發出 ERC-4906 MetadataUpdate

        emit Locked(tokenId); // ERC-5192：鑄造即鎖定
        emit ClaimMinted(claimId, to, tokenId);
    }

    // ---------------------------------------------------------------------
    // 查詢
    // ---------------------------------------------------------------------

    /// @notice 查詢 claimId 對應的 tokenId；回傳 0 代表此 claimId 尚未在本合約鑄造。
    function tokenIdForClaim(bytes32 claimId) external view returns (uint256) {
        return _tokenIdByClaim[claimId];
    }

    /// @notice 查詢 tokenId 的 claimId；代幣不存在時 revert `ERC721NonexistentToken`。
    function claimIdOf(uint256 tokenId) external view returns (bytes32) {
        _requireOwned(tokenId);
        return _claimIdByToken[tokenId];
    }

    /// @notice ERC-5192：已存在的代幣永遠是鎖定狀態；代幣不存在時 revert `ERC721NonexistentToken`。
    function locked(uint256 tokenId) external view override returns (bool) {
        _requireOwned(tokenId);
        return true;
    }

    /// @notice 本合約累計鑄造數量（沒有 burn，因此 tokenId 1..totalMinted 皆存在）。
    function totalMinted() external view returns (uint256) {
        return _lastTokenId;
    }

    // ---------------------------------------------------------------------
    // Soulbound：停用授權與轉移
    // ---------------------------------------------------------------------

    /// @notice 已停用：Soulbound 代幣不可授權他人轉移。
    function approve(address, uint256) public virtual override(ERC721, IERC721) {
        revert ApprovalsDisabled();
    }

    /// @notice 已停用：Soulbound 代幣不可授權他人轉移。
    function setApprovalForAll(address, bool) public virtual override(ERC721, IERC721) {
        revert ApprovalsDisabled();
    }

    /**
     * @dev 所有 ERC-721 狀態變更（mint / transfer / burn）都會經過 `_update`。
     *      代幣已存在（from != 0）代表這是轉移或銷毀，一律 revert；只允許從零地址鑄造。
     *      因此 transferFrom 與兩個 safeTransferFrom 多載不論由誰呼叫都會失敗。
     */
    function _update(address to, uint256 tokenId, address auth) internal virtual override returns (address) {
        if (_ownerOf(tokenId) != address(0)) revert SoulboundTokenNonTransferable(tokenId);
        return super._update(to, tokenId, auth);
    }

    /// @dev 子合約可覆寫的收件者額外檢查（參數為收件地址，例如會員卡每個錢包限一張）。預設不限制。
    function _validateRecipient(address /* to */) internal view virtual {}

    // ---------------------------------------------------------------------
    // Solidity 多重繼承需要的覆寫
    // ---------------------------------------------------------------------

    /// @inheritdoc ERC721URIStorage
    function tokenURI(uint256 tokenId) public view virtual override(ERC721, ERC721URIStorage) returns (string memory) {
        return super.tokenURI(tokenId);
    }

    /**
     * @notice 支援 ERC-165、ERC-721、ERC-721 Metadata、ERC-4906、AccessControl 與 ERC-5192（0xb45a3c0e）。
     */
    function supportsInterface(
        bytes4 interfaceId
    ) public view virtual override(ERC721, ERC721URIStorage, AccessControl) returns (bool) {
        return interfaceId == type(IERC5192).interfaceId || super.supportsInterface(interfaceId);
    }
}
