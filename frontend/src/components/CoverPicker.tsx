import { useId, useRef } from "react";

type Props = {
  label: string;
  file?: File;
  onChange: (file?: File) => void;
};

export function CoverPicker({ label, file, onChange }: Props) {
  const labelId = useId();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="grid gap-1">
      <span id={labelId}>{label}</span>
      <input
        accept="image/png,image/jpeg"
        aria-labelledby={labelId}
        className="sr-only"
        onChange={(event) => onChange(event.target.files?.[0])}
        ref={input}
        type="file"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" onClick={() => input.current?.click()} type="button">
          Choose image
        </button>
        <span className="text-sm text-ink/60">{file?.name ?? "No file selected"}</span>
      </div>
    </div>
  );
}
