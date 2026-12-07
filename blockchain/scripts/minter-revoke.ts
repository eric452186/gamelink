/**
 * 撤銷某個 minter 的 MINTER_ROLE（兩份合約都撤銷）。用法與保護見 scripts/lib/minter-role.ts。
 *   預覽：MINTER=0x... npm run minter:revoke:sepolia
 *   送出：MINTER=0x... CONFIRM=yes npm run minter:revoke:sepolia
 */
import { runMinterRoleScript } from "./lib/minter-role";

runMinterRoleScript("revoke");
