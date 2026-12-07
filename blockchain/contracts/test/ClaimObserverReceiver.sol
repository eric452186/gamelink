// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

/// @dev 測試用：GameLink 合約中本測試需要呼叫的最小介面。
interface IGameLinkClaimMinter {
    function tokenIdForClaim(bytes32 claimId) external view returns (uint256);

    function mint(bytes32 claimId, address to, string calldata uri) external returns (uint256);
}

/**
 * @title ClaimObserverReceiver（僅供測試；部署腳本不會部署此合約）
 * @dev 在 `onERC721Received` 回呼期間：
 *  1. 記錄當下 `tokenIdForClaim(watchedClaimId)`，證明 claimId 對應在外部回呼之前就已寫入；
 *  2. 若 `attemptReentry` 為 true，嘗試以同一個 claimId 重入 `mint`，並記錄 revert 資料，
 *     證明重入無法重複使用 claimId（測試時會先授予本合約 MINTER_ROLE，才能測到真正的重入情境）。
 */
contract ClaimObserverReceiver is IERC721Receiver {
    bytes32 public immutable watchedClaimId;
    bool public immutable attemptReentry;

    uint256 public callbackCount;
    uint256 public observedTokenIdForClaim;
    bool public reentryAttempted;
    bool public reentrySucceeded;
    bytes public reentryRevertData;

    constructor(bytes32 watchedClaimId_, bool attemptReentry_) {
        watchedClaimId = watchedClaimId_;
        attemptReentry = attemptReentry_;
    }

    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        callbackCount += 1;
        IGameLinkClaimMinter token = IGameLinkClaimMinter(msg.sender);
        observedTokenIdForClaim = token.tokenIdForClaim(watchedClaimId);

        if (attemptReentry && !reentryAttempted) {
            reentryAttempted = true;
            try token.mint(watchedClaimId, address(this), "ipfs://gamelink-test/reentry.json") {
                reentrySucceeded = true;
            } catch (bytes memory reason) {
                reentryRevertData = reason;
            }
        }

        return IERC721Receiver.onERC721Received.selector;
    }
}
