// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/**
 * @title IERC5192：Minimal Soulbound NFTs（EIP-5192 參考介面）
 * @notice 依 https://eips.ethereum.org/EIPS/eip-5192 原文宣告。
 * @dev ERC-165 interfaceId = 0xb45a3c0e（只由 `locked(uint256)` 的 selector 組成，事件不計入）。
 *      OpenZeppelin Contracts 5.6.1 沒有提供此介面，因此在專案內宣告。
 */
interface IERC5192 {
    /// @notice 代幣鎖定狀態變為「鎖定」時觸發；代幣鑄造時即為鎖定狀態，應觸發此事件。
    event Locked(uint256 tokenId);

    /// @notice 代幣鎖定狀態變為「解鎖」時觸發。
    /// @dev GameLink 的代幣永遠鎖定，因此本專題合約永遠不會觸發此事件（僅為完整宣告標準介面）。
    event Unlocked(uint256 tokenId);

    /// @notice 回傳 Soulbound 代幣的鎖定狀態。
    /// @dev 依標準，歸屬零地址（不存在）的代幣視為無效，查詢必須 revert。
    function locked(uint256 tokenId) external view returns (bool);
}
