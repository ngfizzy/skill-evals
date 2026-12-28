/** `placeholder` marks owned explanatory text, so views can style it apart from recorded content. */
export interface ResultSection {
  id: string;
  title: string;
  text: string;
  collapsed: boolean;
  placeholder?: boolean;
}

/** One validated criterion verdict. `evidence` is the saved quote verbatim; `note` explains an empty quote. */
export interface VerdictItem {
  id: string;
  text: string;
  required: boolean;
  passed: boolean;
  reason: string;
  evidence?: string;
  note?: string;
}
