type PromptDialogKeyEvent = {
  key: string;
  keyCode: number;
  nativeEvent: { isComposing: boolean };
  preventDefault: () => void;
  stopPropagation: () => void;
};

/** Keep IME confirmation/cancellation inside the text input, not the dialog. */
export function handlePromptDialogKeyDown(
  event: PromptDialogKeyEvent,
  submit: () => void,
  close: () => void,
): void {
  if (event.nativeEvent.isComposing || event.keyCode === 229) {
    // Do not prevent the input method's own default action.
    event.stopPropagation();
    return;
  }

  if (event.key !== 'Enter' && event.key !== 'Escape') return;
  // The overlay also handles Escape. Consume it here to close exactly once.
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Enter') submit();
  else close();
}
