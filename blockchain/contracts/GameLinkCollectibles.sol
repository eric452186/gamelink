// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {GameLinkSoulbound721} from "./GameLinkSoulbound721.sol";

/**
 * @title GameLinkCollectibles
 * @notice GameLink 不可轉讓的成就徽章 / 商品收藏 NFT（GLCOL）。同一錢包可持有多枚（不同 claimId）。
 * @dev 本專題範圍同樣鎖定轉讓，避免外部轉移造成鏈上持有者與 CRM 權益不一致；
 *      「每會員每款商品只取得一次」由後端資產資格（每個資格一個固定 claimId）控管。
 */
contract GameLinkCollectibles is GameLinkSoulbound721 {
    /// @param admin 取得 DEFAULT_ADMIN_ROLE 的地址
    /// @param minter 取得 MINTER_ROLE 的地址
    constructor(
        address admin,
        address minter
    ) GameLinkSoulbound721("GameLink Collectibles", "GLCOL", admin, minter) {}
}
