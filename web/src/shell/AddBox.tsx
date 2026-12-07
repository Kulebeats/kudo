import { Add20Regular } from '@fluentui/react-icons';

/** Where quick add will be. It is shown so the shell has its real shape, and switched off until 0.2. */
export function AddBox() {
  return (
    <div className="add-box" role="note">
      <Add20Regular />
      <span className="grow">Add a task</span>
      <span className="cap">Arrives in 0.2</span>
    </div>
  );
}
