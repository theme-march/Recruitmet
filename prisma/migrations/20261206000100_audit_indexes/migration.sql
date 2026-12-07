-- Audit indexes (additive only; no data changes).
CREATE INDEX `HoldReturn_fileId_status_idx` ON `HoldReturn`(`fileId`, `status`);
CREATE INDEX `Payment_fileId_status_idx` ON `Payment`(`fileId`, `status`);
CREATE INDEX `Payment_collectedAt_idx` ON `Payment`(`collectedAt`);
CREATE INDEX `ProcessingFile_assignedToId_status_idx` ON `ProcessingFile`(`assignedToId`, `status`);
