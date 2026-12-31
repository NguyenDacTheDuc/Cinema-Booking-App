-- AlterTable
ALTER TABLE "Seat" ADD COLUMN "isRemoved" BOOLEAN NOT NULL DEFAULT false;

-- Bản trước xóa hẳn ghế khỏi database. Tạo lại các ghế đó ở trạng thái đã xóa (X)
-- để admin khôi phục được: chỗ nào trong lưới hàng x cột của phòng bị thiếu là ghế đã xóa.
INSERT INTO "Seat" ("roomId", "rowLabel", "columnNumber", "seatTypeId", "isRemoved")
SELECT r."roomId", r."rowLabel", c."columnNumber", r."seatTypeId", true
FROM (SELECT "roomId", "rowLabel", MIN("seatTypeId") AS "seatTypeId" FROM "Seat" GROUP BY "roomId", "rowLabel") r
JOIN (SELECT DISTINCT "roomId", "columnNumber" FROM "Seat") c ON c."roomId" = r."roomId"
ON CONFLICT ("roomId", "rowLabel", "columnNumber") DO NOTHING;
