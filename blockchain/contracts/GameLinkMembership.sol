// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {GameLinkSoulbound721} from "./GameLinkSoulbound721.sol";

/**
 * @title GameLinkMembership
 * @notice GameLink 不可轉讓的 NFT 會員卡（GLMEM）。每個錢包最多持有一張。
 * @dev 會員卡只證明「擁有 GameLink 會員資格」；會員等級、積分與權益一律以 CRM 資料庫為準，
 *      不寫進鏈上或不可變的 metadata。因為代幣不可轉移，鑄造時檢查 balanceOf(to) 即可維持「一錢包一張」。
 */
contract GameLinkMembership is GameLinkSoulbound721 {
    /// @notice 此錢包已持有會員卡。
    error MembershipAlreadyOwned(address wallet);

    /// @param admin 取得 DEFAULT_ADMIN_ROLE 的地址
    /// @param minter 取得 MINTER_ROLE 的地址
    constructor(
        address admin,
        address minter
    ) GameLinkSoulbound721("GameLink Membership", "GLMEM", admin, minter) {}

    /// @dev 每個錢包最多一張會員卡。
    function _validateRecipient(address to) internal view override {
        if (balanceOf(to) > 0) revert MembershipAlreadyOwned(to);
    }
}
