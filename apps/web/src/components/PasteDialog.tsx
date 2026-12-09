import { useState } from 'react';
import { useSession } from '../state/session';
import { useApp } from '../state/store';
import { Button } from './Button';
import { Dialog } from './Dialog';
import styles from './PasteDialog.module.css';

export function PasteDialog() {
  const open = useApp((s) => s.pasteOpen);
  const setOpen = useApp((s) => s.setPasteOpen);
  if (!open) return null;
  return <Paste onClose={() => setOpen(false)} />;
}

function Paste({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const use = () => {
    if (!text.trim()) return;
    useSession.getState().setProblemText(text);
    const { problem } = useSession.getState();
    useApp
      .getState()
      .notify(
        `Read ${problem?.examples.length ?? 0} examples and ${problem?.constraints.length ?? 0} constraints. Check them in the problem panel.`,
      );
    onClose();
  };
  return (
    <Dialog label="Paste a problem" onClose={onClose} width={640}>
      <div className={styles.body}>
        <h2 className={styles.title}>Paste a problem</h2>
        <p className={styles.hint}>
          Copy the whole problem from LeetCode: title, statement, examples and constraints. Anything
          that isn’t read correctly can be fixed afterwards.
        </p>
        <textarea
          className={styles.text}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            '1. Two Sum\nGiven an array of integers nums…\n\nExample 1:\nInput: nums = [2,7,11,15], target = 9\nOutput: [0,1]\n\nConstraints:\n2 <= nums.length <= 10^4'
          }
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.stopPropagation();
              use();
            }
          }}
        />
        <div className={styles.actions}>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={use} unavailable={!text.trim()}>
            Use this problem
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
