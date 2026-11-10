export function recordAuditEvent(transaction, event) {
  return transaction.auditLog.create({
    data: {
      actorUserId: event.actorUserId ?? null,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId ?? null,
      metadata: event.metadata ?? {}
    }
  });
}