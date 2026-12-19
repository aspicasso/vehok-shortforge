import { CircleCheck, TriangleAlert } from 'lucide-react';
import type { Blueprint, BlueprintValidation } from '@vehok/blueprint';
import { t } from '../i18n';
import { Badge, Modal } from './ui';

export function BlueprintModal({
  blueprint,
  validation,
  onClose,
}: {
  blueprint: Blueprint;
  validation: BlueprintValidation;
  onClose: () => void;
}) {
  return (
    <Modal title={t.export.blueprintTitle} hint={t.export.blueprintHint} onClose={onClose} wide>
      <div className="mb-3 flex items-center gap-2">
        <Badge tone={validation.ok ? 'green' : 'red'}>
          {validation.ok ? <CircleCheck size={12} /> : <TriangleAlert size={12} />}
          {validation.ok ? t.export.valid : t.export.invalid}
        </Badge>
        <span className="font-mono text-xs text-slate-500">schema_version {blueprint.schema_version}</span>
      </div>
      {!validation.ok && (
        <ul className="mb-3 space-y-1 rounded-lg border border-red-400/30 bg-red-400/8 p-3 font-mono text-xs text-red-200">
          {validation.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <pre className="overflow-auto rounded-lg bg-ink-950 p-4 font-mono text-xs leading-relaxed text-slate-300">
        {JSON.stringify(blueprint, null, 2)}
      </pre>
    </Modal>
  );
}
