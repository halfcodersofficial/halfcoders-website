-- A bootcamp outline gets the publish and hide controls a traditional one
-- already has. Each item can be published by hand ahead of its date, or
-- hidden from students; a whole week can be hidden too, on either course
-- type. Every existing row starts as it behaves today — items on their date,
-- weeks shown — so students see no change until someone uses the controls.

-- CreateEnum
CREATE TYPE "learning"."OutlineItemRelease" AS ENUM ('ON_DATE', 'PUBLISHED', 'HIDDEN');

-- AlterTable
ALTER TABLE "learning"."outline_week" ADD COLUMN     "isHidden" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "learning"."outline_item" ADD COLUMN     "release" "learning"."OutlineItemRelease" NOT NULL DEFAULT 'ON_DATE';
