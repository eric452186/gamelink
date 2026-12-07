/**
 * 授予另一個 minter 測試錢包 MINTER_ROLE（兩份合約都授予）。用法與保護見 scripts/lib/minter-role.ts。
 *   預覽：MINTER=0x... npm run minter:grant:sepolia
 *   送出：MINTER=0x... CONFIRM=yes npm run minter:grant:sepolia
 */
import { runMinterRoleScript } from "./lib/minter-role";

runMinterRoleScript("grant");
