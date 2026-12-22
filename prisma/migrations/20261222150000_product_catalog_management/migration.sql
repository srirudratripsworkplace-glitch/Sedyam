ALTER TABLE `Product`
  ADD COLUMN `subcategory` VARCHAR(180) NULL,
  ADD COLUMN `price` DECIMAL(12,2) NULL,
  ADD COLUMN `categoryId` INTEGER NULL;

CREATE TABLE `ProductCategory` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `channel` ENUM('CUSTOMERS','B2B','RETAILERS') NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ProductCategory_name_key` (`name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ProductImage` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `productId` INTEGER NOT NULL,
  `path` VARCHAR(500) NOT NULL,
  `alt` VARCHAR(240) NULL,
  `position` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `ProductImage_productId_position_idx` (`productId`,`position`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ProductVariant` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `productId` INTEGER NOT NULL,
  `name` VARCHAR(180) NOT NULL,
  `price` DECIMAL(12,2) NULL,
  `stock` INTEGER NOT NULL DEFAULT 0,
  `sku` VARCHAR(100) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `ProductVariant_productId_idx` (`productId`),
  UNIQUE INDEX `ProductVariant_productId_sku_key` (`productId`,`sku`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `ProductCategory` (`name`,`channel`,`updatedAt`) VALUES
  ('Customers','CUSTOMERS',CURRENT_TIMESTAMP(3)),
  ('B2B','B2B',CURRENT_TIMESTAMP(3)),
  ('Retailers','RETAILERS',CURRENT_TIMESTAMP(3));

UPDATE `Product` p JOIN `ProductCategory` c ON c.`channel` = p.`category` SET p.`categoryId` = c.`id`;

ALTER TABLE `Product`
  ADD INDEX `Product_categoryId_idx` (`categoryId`),
  ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ProductCategory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ProductImage`
  ADD CONSTRAINT `ProductImage_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ProductVariant`
  ADD CONSTRAINT `ProductVariant_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
