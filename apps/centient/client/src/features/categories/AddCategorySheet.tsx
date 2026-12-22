// Add a spending or income category.
import { Block, Button } from 'konsta/react';
import { useState } from 'react';
import type { Category } from '../../../../src/repos/categories';
import { CATEGORY_KINDS } from '../../lib/format';
import { InputRow } from '../../ui/Fields';
import { Group } from '../../ui/List';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { categoryApi } from '../../models/category';
import { persist } from '../../models/query';

const KINDS = (Object.keys(CATEGORY_KINDS) as Category['kind'][]).map(k => ({
  value: k,
  label: CATEGORY_KINDS[k],
}));

export function AddCategorySheet({
  open,
  initialKind,
  onClose,
}: {
  open: boolean;
  /** The kind of the group whose Add was tapped; the person can still switch it. */
  initialKind: Category['kind'];
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState(initialKind);
  const add = async () => {
    if (await persist(() => categoryApi.create({ name: name.trim(), kind }))) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add category">
      <Segmented label="Kind" value={kind} onChange={setKind} options={KINDS} />
      <Group>
        <InputRow label="Name" value={name} onInput={setName} />
      </Group>
      <Block>
        <Button large rounded disabled={!name.trim()} onClick={add}>
          {name.trim() ? 'Add category' : 'Enter a name'}
        </Button>
      </Block>
    </Sheet>
  );
}
