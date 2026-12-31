-- CreateEnum
CREATE TYPE "FoodCategory" AS ENUM ('combo', 'popcorn', 'drink', 'snack', 'meal');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "foodAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Food" (
    "id" SERIAL NOT NULL,
    "name" CITEXT NOT NULL,
    "category" "FoodCategory" NOT NULL,
    "description" VARCHAR(300),
    "price" DECIMAL(10,2) NOT NULL,
    "imageUrl" VARCHAR(500),
    "status" "EntityStatus" NOT NULL DEFAULT 'active',

    CONSTRAINT "Food_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingFood" (
    "bookingId" INTEGER NOT NULL,
    "foodId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "priceAtBooking" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "BookingFood_pkey" PRIMARY KEY ("bookingId","foodId")
);

-- CreateTable
CREATE TABLE "Rating" (
    "userId" INTEGER NOT NULL,
    "movieId" INTEGER NOT NULL,
    "stars" INTEGER NOT NULL,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("userId","movieId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Food_name_key" ON "Food"("name");

-- CreateIndex
CREATE INDEX "Rating_movieId_idx" ON "Rating"("movieId");

-- AddForeignKey
ALTER TABLE "BookingFood" ADD CONSTRAINT "BookingFood_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingFood" ADD CONSTRAINT "BookingFood_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Thực đơn ban đầu, admin sửa giá, thêm ảnh hoặc xóa trong trang quản trị
INSERT INTO "Food" ("name", "category", "description", "price") VALUES
('Combo Một Mình', 'combo', '1 bắp rang ngọt, 1 nước ngọt có ga', 75000),
('Combo Cặp Đôi', 'combo', '1 bắp rang mix vị, 2 nước ngọt có ga', 109000),
('Combo Gia Đình', 'combo', '2 bắp rang mix vị, 4 nước ngọt có ga', 209000),
('Bắp rang ngọt', 'popcorn', 'Bắp rang phủ caramel', 49000),
('Bắp rang mặn', 'popcorn', 'Bắp rang bơ vị mặn', 49000),
('Bắp rang mix vị', 'popcorn', 'Nửa ngọt, nửa mặn', 55000),
('Nước ngọt có ga', 'drink', NULL, 35000),
('Nước suối', 'drink', NULL, 20000),
('Trà đào cam sả', 'drink', 'Đồ uống pha chế theo mùa', 45000),
('Gà popcorn', 'snack', NULL, 49000),
('Gà karaage', 'snack', NULL, 55000),
('Khoai tây chiên', 'snack', NULL, 39000),
('Khoai tây chiên nấm truffle', 'snack', NULL, 59000),
('Hotdog xúc xích', 'snack', NULL, 45000),
('Bánh mì que', 'snack', NULL, 25000),
('Da gà chiên giòn', 'snack', NULL, 45000),
('Da cá chiên giòn', 'snack', NULL, 45000),
('Viên chiên thập cẩm', 'snack', NULL, 39000),
('Burger bò', 'meal', NULL, 69000),
('Sandwich', 'meal', NULL, 49000),
('Mì Ý sốt bò bằm', 'meal', NULL, 79000),
('Cơm gà', 'meal', NULL, 69000),
('Bún bò', 'meal', NULL, 65000),
('Miến gà', 'meal', NULL, 65000),
('Bánh ngọt', 'meal', 'Bánh trong ngày', 39000);
