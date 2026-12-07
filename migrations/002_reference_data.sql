-- 參考資料：任務定義與首批商品（屬於業務規格本身，非 demo 帳號資料）。
-- 時間以 migration 執行當下的 UTC ISO 字串寫入。

INSERT INTO tasks (code, name, description, points_reward, xp_reward, frequency, active, sort_order) VALUES
  ('DAILY_LOGIN', '每日登入', '今天登入 GameLink 即可領取，每個台北日期限領一次。', 100, 100, 'DAILY', 1, 1),
  ('DAILY_ADVENTURE', '完成一場冒險', '閱讀冒險簡報並答對三題世界觀問答，完成後當日可領一次。', 200, 200, 'DAILY', 1, 2),
  ('ADVANCED_CHALLENGE', '完成進階挑戰', '破解「星門解謎」三段抉擇（一次性），首次完成另得「冒險者徽章」。', 300, 300, 'ONCE', 1, 3),
  ('LOGIN_STREAK_7', '連續登入 7 天', '累積 7 個連續的台北日期都有登入紀錄即可領取（一次性）。', 500, 500, 'ONCE', 1, 4);

INSERT INTO products (sku, title, description, category, rarity, image_path, price_type, price_amount, stock_remaining, initial_supply, min_level, vip_only, active, created_at, updated_at) VALUES
  ('WPN-LEGEND-001', '傳說武器外觀', '以晨星鍛爐淬鍊的長劍外觀，劍身流動青色以太光紋。純外觀收藏，不影響任何數值。', 'WEAPON_SKIN', 'LEGENDARY', '/items/legend-weapon.svg', 'POINTS', 300, 100, 100, 'BRONZE', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('SKN-STARNIGHT-001', '星夜騎士造型', '晨星騎士團的夜巡戰甲，盔甲上映著整片星空。白銀會員以上可兌換。', 'CHARACTER_SKIN', 'EPIC', '/items/starnight-knight.svg', 'POINTS', 500, 60, 60, 'SILVER', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('BDG-GOLDDRAGON-001', '黃金龍徽章', '紀念守護光環城的黃金古龍，限黃金會員以上兌換的榮譽徽章。', 'BADGE', 'LEGENDARY', '/items/golden-dragon-badge.svg', 'POINTS', 800, 30, 30, 'GOLD', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('SKN-STARTRAVELER-001', '星際旅者造型', '穿越星門的旅者裝束，面罩倒映著遠方行星。', 'CHARACTER_SKIN', 'RARE', '/items/star-traveler.svg', 'TWD', 199, 50, 50, 'BRONZE', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('WPN-PHANTOM-001', '幻影之刃收藏', '揮動時留下紫色殘影的彎刃外觀，白銀會員以上可購買。', 'WEAPON_SKIN', 'EPIC', '/items/phantom-blade.svg', 'TWD', 299, 20, 20, 'SILVER', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('BDG-DIAMOND-GENESIS-001', '鑽石創世徽章', '記錄星鏈大陸創世之初的鑽石紋章，僅限鑽石會員。', 'BADGE', 'MYTHIC', '/items/diamond-genesis-badge.svg', 'TWD', 399, 10, 10, 'DIAMOND', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
