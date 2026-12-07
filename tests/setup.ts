/**
 * 每個測試檔各自使用一個「記憶體內」SQLite（:memory:），絕不碰使用者的 data/gamelink.sqlite。
 * 需要檔案型資料庫的測試（例如重啟後資料仍在）會自行指定作業系統暫存目錄中的檔案。
 */
process.env.DATABASE_PATH = ":memory:";
process.env.NFT_MODE = process.env.TEST_NFT_MODE ?? "mock";
process.env.APP_ORIGIN = "http://localhost:3000";
