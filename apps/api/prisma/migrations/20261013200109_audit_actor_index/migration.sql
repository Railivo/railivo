-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_action_createdAt_idx" ON "AuditLog"("actorUserId", "action", "createdAt");
