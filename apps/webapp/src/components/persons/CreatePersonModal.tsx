import { Dialog, DialogBody, DialogContent, DialogHeader } from '#apps/webapp/components/ui/dialog';
import type { Person } from '#apps/webapp/types/person';
import { PersonForm } from './PersonForm';

interface CreatePersonModalProps {
  onSave: (person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onCancel: () => void;
  databaseWaking?: boolean;
}

export const CreatePersonModal = ({ onSave, onCancel, databaseWaking }: CreatePersonModalProps) => (
  <Dialog
    open
    onOpenChange={(open) => {
      if (!open) {
        onCancel();
      }
    }}
  >
    <DialogContent size="sm">
      <DialogHeader title="Create Person" />
      <DialogBody>
        <PersonForm
          onSave={onSave}
          onCancel={onCancel}
          isLoading={false}
          databaseWaking={databaseWaking}
        />
      </DialogBody>
    </DialogContent>
  </Dialog>
);
