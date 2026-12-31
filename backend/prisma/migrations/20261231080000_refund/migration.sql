-- AlterEnum
ALTER TYPE "BookingStatus" ADD VALUE 'refund_pending';
ALTER TYPE "BookingStatus" ADD VALUE 'refunded';

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'refunded';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "cancelledAt" TIMESTAMP(3), ADD COLUMN "refundedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "refundMethod" VARCHAR(10), ADD COLUMN "refundTransactionNo" VARCHAR(30), ADD COLUMN "refundedAt" TIMESTAMP(3);
