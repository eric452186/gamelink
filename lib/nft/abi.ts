/**
 * GameLinkMembership／GameLinkCollectibles 的 ethers v6 human-readable ABI。
 * 與 blockchain/README.md 第 5 節相同；合約測試會檢查編譯後 ABI 與此清單相容。
 * 只包含公開資訊（沒有任何金鑰或位址）。
 */
export const GAMELINK_NFT_ABI = [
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
  "function transferFrom(address from, address to, uint256 tokenId)",
  "event ClaimMinted(bytes32 indexed claimId, address indexed to, uint256 indexed tokenId)",
  "event Locked(uint256 tokenId)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  "error ZeroAddress()",
  "error InvalidClaimId()",
  "error EmptyTokenURI()",
  "error ClaimAlreadyUsed(bytes32 claimId, uint256 tokenId)",
  "error SoulboundTokenNonTransferable(uint256 tokenId)",
  "error ApprovalsDisabled()",
  "error MembershipAlreadyOwned(address wallet)",
  "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721InvalidReceiver(address receiver)",
  "error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)",
] as const;

/** 合約自訂錯誤 → 給玩家／管理員看的說明 */
export const REVERT_MESSAGE: Record<string, string> = {
  MembershipAlreadyOwned: "此錢包已持有 GameLink 會員卡 NFT（每個錢包限一張）。",
  ClaimAlreadyUsed: "此資格已在鏈上鑄造過。",
  AccessControlUnauthorizedAccount: "伺服器 minter 沒有 MINTER_ROLE，請檢查合約部署與 MINTER_PRIVATE_KEY 設定。",
  ERC721InvalidReceiver: "收件錢包無法接收 NFT（合約地址未實作 onERC721Received）。",
  InvalidClaimId: "資格 ID 無效。",
  EmptyTokenURI: "metadata 網址為空。",
  SoulboundTokenNonTransferable: "GameLink NFT 不可轉讓。",
};
