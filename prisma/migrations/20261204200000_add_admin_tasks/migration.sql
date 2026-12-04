CREATE TYPE "AdminTaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE "AdminTaskPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

CREATE TABLE "admin_tasks" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" "AdminTaskStatus" NOT NULL DEFAULT 'TODO',
  "priority" "AdminTaskPriority" NOT NULL DEFAULT 'NORMAL',
  "due_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_by_account_id" UUID NOT NULL,
  "assigned_to_account_id" UUID NOT NULL,
  "completed_by_account_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admin_tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_task_events" (
  "id" UUID NOT NULL,
  "task_id" UUID NOT NULL,
  "actor_account_id" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "from_status" "AdminTaskStatus",
  "to_status" "AdminTaskStatus",
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_task_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_tasks_assigned_to_account_id_status_due_at_idx" ON "admin_tasks"("assigned_to_account_id", "status", "due_at");
CREATE INDEX "admin_tasks_created_by_account_id_created_at_idx" ON "admin_tasks"("created_by_account_id", "created_at");
CREATE INDEX "admin_tasks_status_due_at_idx" ON "admin_tasks"("status", "due_at");
CREATE INDEX "admin_task_events_task_id_created_at_idx" ON "admin_task_events"("task_id", "created_at");
CREATE INDEX "admin_task_events_actor_account_id_created_at_idx" ON "admin_task_events"("actor_account_id", "created_at");

ALTER TABLE "admin_tasks"
  ADD CONSTRAINT "admin_tasks_created_by_account_id_fkey"
  FOREIGN KEY ("created_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "admin_tasks_assigned_to_account_id_fkey"
  FOREIGN KEY ("assigned_to_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "admin_tasks_completed_by_account_id_fkey"
  FOREIGN KEY ("completed_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_task_events"
  ADD CONSTRAINT "admin_task_events_task_id_fkey"
  FOREIGN KEY ("task_id") REFERENCES "admin_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "admin_task_events_actor_account_id_fkey"
  FOREIGN KEY ("actor_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
