-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `unit` VARCHAR(150) NULL,
    `description` TEXT NULL,
    `is_system` BOOLEAN NOT NULL DEFAULT false,
    `is_internal` BOOLEAN NOT NULL DEFAULT true,
    `is_super_admin` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(100) NOT NULL,
    `module_code` VARCHAR(16) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `is_audit_hard_locked` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `permissions_key_key`(`key`),
    INDEX `permissions_module_code_idx`(`module_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `role_id` CHAR(36) NOT NULL,
    `permission_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `role_permissions_permission_id_idx`(`permission_id`),
    PRIMARY KEY (`role_id`, `permission_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `username` VARCHAR(64) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `full_name` VARCHAR(150) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role_id` CHAR(36) NOT NULL,
    `unit` VARCHAR(150) NULL,
    `phone` VARCHAR(32) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `is_protected` BOOLEAN NOT NULL DEFAULT false,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_role_id_is_active_idx`(`role_id`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_permission_overrides` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `permission_id` CHAR(36) NOT NULL,
    `allowed` BOOLEAN NOT NULL,
    `reason` TEXT NULL,
    `granted_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `user_permission_overrides_permission_id_idx`(`permission_id`),
    INDEX `user_permission_overrides_granted_by_id_idx`(`granted_by_id`),
    UNIQUE INDEX `user_permission_overrides_user_id_permission_id_key`(`user_id`, `permission_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refresh_tokens` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `family_id` CHAR(36) NOT NULL,
    `user_agent` TEXT NULL,
    `ip_address` VARCHAR(45) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `refresh_tokens_token_hash_key`(`token_hash`),
    INDEX `refresh_tokens_user_id_revoked_at_expires_at_idx`(`user_id`, `revoked_at`, `expires_at`),
    INDEX `refresh_tokens_family_id_idx`(`family_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `projects` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `client_name` VARCHAR(191) NOT NULL,
    `contract_number` VARCHAR(100) NULL,
    `target_respondent_count` INTEGER UNSIGNED NOT NULL DEFAULT 6,
    `status` ENUM('ACTIVE', 'COMPLETED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `source` VARCHAR(32) NOT NULL DEFAULT 'manual',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `projects_code_key`(`code`),
    INDEX `projects_status_name_idx`(`status`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `personnel` (
    `id` CHAR(36) NOT NULL,
    `employee_code` VARCHAR(64) NULL,
    `name` VARCHAR(150) NOT NULL,
    `division` VARCHAR(150) NOT NULL,
    `whatsapp` VARCHAR(32) NULL,
    `email` VARCHAR(191) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `personnel_employee_code_key`(`employee_code`),
    UNIQUE INDEX `personnel_email_key`(`email`),
    INDEX `personnel_is_active_name_idx`(`is_active`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `qr_links` (
    `id` CHAR(36) NOT NULL,
    `qr_code_label` VARCHAR(32) NOT NULL,
    `short_code` VARCHAR(32) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `type` ENUM('GENERAL', 'PROJECT') NOT NULL DEFAULT 'PROJECT',
    `category_mode` ENUM('LOCKED', 'OPEN') NOT NULL DEFAULT 'OPEN',
    `locked_category` ENUM('A', 'B', 'C') NULL,
    `project_id` CHAR(36) NULL,
    `personnel_id` CHAR(36) NULL,
    `prefill_client_name` VARCHAR(150) NULL,
    `prefill_client_institution` VARCHAR(191) NULL,
    `prefill_client_role` VARCHAR(150) NULL,
    `prefill_client_phone` VARCHAR(32) NULL,
    `expiry_preset` VARCHAR(32) NULL,
    `expires_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoked_reason` TEXT NULL,
    `open_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `submit_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `last_opened_at` DATETIME(3) NULL,
    `last_submitted_at` DATETIME(3) NULL,
    `last_device` VARCHAR(64) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `qr_links_qr_code_label_key`(`qr_code_label`),
    UNIQUE INDEX `qr_links_short_code_key`(`short_code`),
    INDEX `qr_links_project_id_revoked_at_expires_at_idx`(`project_id`, `revoked_at`, `expires_at`),
    INDEX `qr_links_type_created_at_idx`(`type`, `created_at`),
    INDEX `qr_links_created_by_id_idx`(`created_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `qr_scan_logs` (
    `id` CHAR(36) NOT NULL,
    `visit_code` VARCHAR(64) NOT NULL,
    `qr_link_id` CHAR(36) NOT NULL,
    `status` ENUM('OPENED', 'SUBMITTED') NOT NULL DEFAULT 'OPENED',
    `device_type` VARCHAR(32) NULL,
    `user_agent` TEXT NULL,
    `ip_hash` CHAR(64) NULL,
    `opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `submitted_at` DATETIME(3) NULL,
    `duration_seconds` INTEGER UNSIGNED NULL,
    `survey_response_id` CHAR(36) NULL,

    UNIQUE INDEX `qr_scan_logs_visit_code_key`(`visit_code`),
    INDEX `qr_scan_logs_qr_link_id_opened_at_idx`(`qr_link_id`, `opened_at`),
    INDEX `qr_scan_logs_survey_response_id_idx`(`survey_response_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `survey_responses` (
    `id` CHAR(36) NOT NULL,
    `reference_no` VARCHAR(64) NOT NULL,
    `idempotency_key` VARCHAR(128) NULL,
    `source` ENUM('PUBLIC_GENERAL', 'PUBLIC_QR', 'EXCEL_IMPORT') NOT NULL DEFAULT 'PUBLIC_GENERAL',
    `category` ENUM('A', 'B', 'C') NOT NULL,
    `language` VARCHAR(8) NOT NULL DEFAULT 'id',
    `project_id` CHAR(36) NULL,
    `project_code_snapshot` VARCHAR(64) NULL,
    `project_name_snapshot` VARCHAR(191) NOT NULL,
    `personnel_id` CHAR(36) NULL,
    `accompanying_personnel_name` VARCHAR(150) NULL,
    `qr_link_id` CHAR(36) NULL,
    `import_batch_id` CHAR(36) NULL,
    `respondent_code` VARCHAR(64) NULL,
    `client_name` VARCHAR(150) NOT NULL,
    `client_institution` VARCHAR(191) NULL,
    `client_section` VARCHAR(150) NULL,
    `client_role` VARCHAR(150) NULL,
    `client_phone` VARCHAR(32) NULL,
    `client_email` VARCHAR(191) NULL,
    `general_notes` TEXT NULL,
    `has_low_score` BOOLEAN NOT NULL DEFAULT false,
    `consent_accepted` BOOLEAN NOT NULL DEFAULT true,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `period_year` SMALLINT UNSIGNED NOT NULL,
    `period_month` TINYINT UNSIGNED NOT NULL,
    `date_precision` VARCHAR(16) NOT NULL DEFAULT 'exact',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `survey_responses_reference_no_key`(`reference_no`),
    UNIQUE INDEX `survey_responses_idempotency_key_key`(`idempotency_key`),
    INDEX `survey_responses_period_year_period_month_project_id_idx`(`period_year`, `period_month`, `project_id`),
    INDEX `survey_responses_project_id_category_submitted_at_idx`(`project_id`, `category`, `submitted_at`),
    INDEX `survey_responses_has_low_score_submitted_at_idx`(`has_low_score`, `submitted_at`),
    INDEX `survey_responses_import_batch_id_idx`(`import_batch_id`),
    INDEX `survey_responses_qr_link_id_idx`(`qr_link_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `survey_answers` (
    `id` CHAR(36) NOT NULL,
    `survey_response_id` CHAR(36) NOT NULL,
    `category` ENUM('A', 'B', 'C') NOT NULL,
    `indicator_code` VARCHAR(8) NOT NULL,
    `importance_score` TINYINT UNSIGNED NOT NULL,
    `satisfaction_score` TINYINT UNSIGNED NOT NULL,
    `low_score_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `survey_answers_indicator_code_satisfaction_score_idx`(`indicator_code`, `satisfaction_score`),
    INDEX `survey_answers_category_indicator_code_idx`(`category`, `indicator_code`),
    UNIQUE INDEX `survey_answers_survey_response_id_indicator_code_key`(`survey_response_id`, `indicator_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `complaints` (
    `id` CHAR(36) NOT NULL,
    `ticket_no` VARCHAR(64) NOT NULL,
    `idempotency_key` VARCHAR(128) NULL,
    `source` ENUM('PUBLIC_FORM', 'MANUAL_ADMIN', 'EXCEL_IMPORT') NOT NULL DEFAULT 'PUBLIC_FORM',
    `language` VARCHAR(8) NOT NULL DEFAULT 'id',
    `project_id` CHAR(36) NULL,
    `project_code_snapshot` VARCHAR(64) NULL,
    `project_name_snapshot` VARCHAR(191) NOT NULL,
    `qr_link_id` CHAR(36) NULL,
    `import_batch_id` CHAR(36) NULL,
    `reporter_name` VARCHAR(150) NOT NULL,
    `reporter_company` VARCHAR(191) NULL,
    `reporter_contact` VARCHAR(100) NULL,
    `complaint_type` ENUM('TEKNIS', 'NON_TEKNIS') NOT NULL,
    `urgency` ENUM('RENDAH', 'SEDANG', 'TINGGI', 'KRITIS') NOT NULL DEFAULT 'SEDANG',
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `sla_hours` SMALLINT UNSIGNED NOT NULL DEFAULT 48,
    `sla_due_at` DATETIME(3) NOT NULL,
    `in_progress_at` DATETIME(3) NULL,
    `resolved_at` DATETIME(3) NULL,
    `assigned_personnel_id` CHAR(36) NULL,
    `pic_name` VARCHAR(150) NULL,
    `project_manager_name` VARCHAR(150) NULL,
    `site_manager_name` VARCHAR(150) NULL,
    `project_admin_name` VARCHAR(150) NULL,
    `root_cause_analysis` TEXT NULL,
    `corrective_action` TEXT NULL,
    `preventive_action` TEXT NULL,
    `timeline_notes` JSON NULL,
    `consent_accepted` BOOLEAN NOT NULL DEFAULT true,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `period_year` SMALLINT UNSIGNED NOT NULL,
    `period_month` TINYINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `complaints_ticket_no_key`(`ticket_no`),
    UNIQUE INDEX `complaints_idempotency_key_key`(`idempotency_key`),
    INDEX `complaints_status_sla_due_at_idx`(`status`, `sla_due_at`),
    INDEX `complaints_period_year_period_month_project_id_idx`(`period_year`, `period_month`, `project_id`),
    INDEX `complaints_complaint_type_status_idx`(`complaint_type`, `status`),
    INDEX `complaints_import_batch_id_idx`(`import_batch_id`),
    INDEX `complaints_assigned_personnel_id_status_idx`(`assigned_personnel_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `complaint_attachments` (
    `id` CHAR(36) NOT NULL,
    `complaint_id` CHAR(36) NOT NULL,
    `storage_bucket` VARCHAR(100) NOT NULL,
    `object_key` VARCHAR(191) NOT NULL,
    `original_name` VARCHAR(191) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `sha256_checksum` CHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `complaint_attachments_object_key_key`(`object_key`),
    INDEX `complaint_attachments_complaint_id_idx`(`complaint_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_batches` (
    `id` CHAR(36) NOT NULL,
    `batch_code` VARCHAR(64) NOT NULL,
    `type` ENUM('SURVEY', 'COMPLAINT') NOT NULL,
    `mode` ENUM('APPEND', 'REPLACE') NOT NULL DEFAULT 'APPEND',
    `status` ENUM('COMMITTED', 'ROLLED_BACK') NOT NULL DEFAULT 'COMMITTED',
    `file_name` VARCHAR(191) NOT NULL,
    `detected_format` VARCHAR(64) NULL,
    `total_source_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `imported_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `skipped_duplicate_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `error_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `metadata` JSON NULL,
    `created_by_id` CHAR(36) NULL,
    `rolled_back_by_id` CHAR(36) NULL,
    `rolled_back_at` DATETIME(3) NULL,
    `rollback_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `import_batches_batch_code_key`(`batch_code`),
    INDEX `import_batches_type_status_created_at_idx`(`type`, `status`, `created_at`),
    INDEX `import_batches_created_by_id_idx`(`created_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_recipients` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `notify_survey` BOOLEAN NOT NULL DEFAULT true,
    `notify_low_score` BOOLEAN NOT NULL DEFAULT true,
    `notify_complaint` BOOLEAN NOT NULL DEFAULT true,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `notification_recipients_email_key`(`email`),
    INDEX `notification_recipients_is_active_notify_survey_notify_low_s_idx`(`is_active`, `notify_survey`, `notify_low_score`, `notify_complaint`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `key` VARCHAR(100) NOT NULL,
    `value` TEXT NOT NULL,
    `value_type` ENUM('STRING', 'NUMBER', 'BOOLEAN', 'JSON') NOT NULL DEFAULT 'STRING',
    `category` VARCHAR(64) NOT NULL,
    `description` TEXT NULL,
    `updated_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `system_settings_category_idx`(`category`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_logs` (
    `id` CHAR(36) NOT NULL,
    `event_type` ENUM('SURVEY_SUBMITTED', 'SURVEY_LOW_SCORE', 'COMPLAINT_SUBMITTED', 'TEST_EMAIL') NOT NULL,
    `driver` VARCHAR(32) NOT NULL,
    `recipient_id` CHAR(36) NULL,
    `recipient_email` VARCHAR(191) NOT NULL,
    `subject` VARCHAR(191) NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'FAILED', 'LOGGED') NOT NULL DEFAULT 'QUEUED',
    `attempt_count` TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `error_message` TEXT NULL,
    `payload_summary` TEXT NULL,
    `reference_no` VARCHAR(64) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `email_logs_event_type_status_created_at_idx`(`event_type`, `status`, `created_at`),
    INDEX `email_logs_recipient_email_created_at_idx`(`recipient_email`, `created_at`),
    INDEX `email_logs_recipient_id_idx`(`recipient_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(36) NOT NULL,
    `actor_user_id` CHAR(36) NULL,
    `actor_name` VARCHAR(150) NOT NULL,
    `actor_email` VARCHAR(191) NULL,
    `module` VARCHAR(64) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `target_type` VARCHAR(64) NULL,
    `target_id` CHAR(36) NULL,
    `target_ref` VARCHAR(100) NULL,
    `reason` TEXT NULL,
    `before_payload` JSON NULL,
    `after_payload` JSON NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_module_created_at_idx`(`module`, `created_at`),
    INDEX `audit_logs_actor_user_id_created_at_idx`(`actor_user_id`, `created_at`),
    INDEX `audit_logs_target_ref_created_at_idx`(`target_ref`, `created_at`),
    INDEX `audit_logs_action_created_at_idx`(`action`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permission_id_fkey` FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_permission_overrides` ADD CONSTRAINT `user_permission_overrides_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_permission_overrides` ADD CONSTRAINT `user_permission_overrides_permission_id_fkey` FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_permission_overrides` ADD CONSTRAINT `user_permission_overrides_granted_by_id_fkey` FOREIGN KEY (`granted_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_links` ADD CONSTRAINT `qr_links_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_links` ADD CONSTRAINT `qr_links_personnel_id_fkey` FOREIGN KEY (`personnel_id`) REFERENCES `personnel`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_links` ADD CONSTRAINT `qr_links_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_scan_logs` ADD CONSTRAINT `qr_scan_logs_qr_link_id_fkey` FOREIGN KEY (`qr_link_id`) REFERENCES `qr_links`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_scan_logs` ADD CONSTRAINT `qr_scan_logs_survey_response_id_fkey` FOREIGN KEY (`survey_response_id`) REFERENCES `survey_responses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `survey_responses` ADD CONSTRAINT `survey_responses_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `survey_responses` ADD CONSTRAINT `survey_responses_personnel_id_fkey` FOREIGN KEY (`personnel_id`) REFERENCES `personnel`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `survey_responses` ADD CONSTRAINT `survey_responses_qr_link_id_fkey` FOREIGN KEY (`qr_link_id`) REFERENCES `qr_links`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `survey_responses` ADD CONSTRAINT `survey_responses_import_batch_id_fkey` FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `survey_answers` ADD CONSTRAINT `survey_answers_survey_response_id_fkey` FOREIGN KEY (`survey_response_id`) REFERENCES `survey_responses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaints` ADD CONSTRAINT `complaints_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaints` ADD CONSTRAINT `complaints_assigned_personnel_id_fkey` FOREIGN KEY (`assigned_personnel_id`) REFERENCES `personnel`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaints` ADD CONSTRAINT `complaints_qr_link_id_fkey` FOREIGN KEY (`qr_link_id`) REFERENCES `qr_links`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaints` ADD CONSTRAINT `complaints_import_batch_id_fkey` FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_attachments` ADD CONSTRAINT `complaint_attachments_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_batches` ADD CONSTRAINT `import_batches_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_batches` ADD CONSTRAINT `import_batches_rolled_back_by_id_fkey` FOREIGN KEY (`rolled_back_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_settings` ADD CONSTRAINT `system_settings_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_logs` ADD CONSTRAINT `email_logs_recipient_id_fkey` FOREIGN KEY (`recipient_id`) REFERENCES `notification_recipients`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
