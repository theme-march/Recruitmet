-- Stage descriptions also carry the serialized custom form fields and document requirements,
-- which easily exceed VARCHAR(191).
ALTER TABLE `CountryWorkflowStage` MODIFY `description` TEXT NULL;
