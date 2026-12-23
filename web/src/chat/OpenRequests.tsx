import { openRequestsOf } from '@jarvos/sdk';
import { useJarvState } from '@/jarv';
import { SecretRequestCard } from '@/vault/SecretRequestCard';
import { ApprovalCard } from '@/widgets/ApprovalCard';

/**
 * Offene Formulare und Freigaben stehen immer am Ende des Verlaufs, auch wenn das Gespräch
 * weitergeht. Sind sie beantwortet, erscheinen sie an der Antwort, zu der sie gehören.
 */
export function OpenRequests({
  conversationId,
  creatureName,
}: {
  conversationId: string;
  creatureName: string;
}) {
  const { objects } = useJarvState();
  return openRequestsOf(objects, conversationId).map((request) => (
    <li key={request.id}>
      {request.kind === 'approval' ? (
        <ApprovalCard approval={request} creatureName={creatureName} />
      ) : (
        <SecretRequestCard request={request} creatureName={creatureName} />
      )}
    </li>
  ));
}
