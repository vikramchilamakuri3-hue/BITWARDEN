import { useState } from "react";
import { Copy, Eye, EyeOff, Wand2 } from "lucide-react";

import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from "../lib/generator";
import { copyToClipboard } from "../store/ui";

interface PasswordInputProps {
  id?: string;
  value: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  allowGenerate?: boolean;
  autoComplete?: string;
  ariaLabel?: string;
}

export function PasswordInput({
  id,
  value,
  onChange,
  placeholder = "Enter a password",
  readOnly = false,
  allowGenerate = false,
  autoComplete = "new-password",
  ariaLabel,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative flex items-center">
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        readOnly={readOnly}
        autoComplete={autoComplete}
        spellCheck={false}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(event) => onChange?.(event.target.value)}
        className="input pr-24 font-mono text-[13px]"
      />
      <div className="absolute right-1.5 flex items-center gap-0.5">
        {allowGenerate && onChange ? (
          <button
            type="button"
            className="btn-ghost p-1.5"
            title="Generate a strong password"
            aria-label="Generate a strong password"
            onClick={() => {
              onChange(generatePassword(DEFAULT_PASSWORD_OPTIONS));
              setVisible(true);
            }}
          >
            <Wand2 size={16} />
          </button>
        ) : null}
        <button
          type="button"
          className="btn-ghost p-1.5"
          title={visible ? "Hide" : "Reveal"}
          aria-label={visible ? "Hide password" : "Reveal password"}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        <button
          type="button"
          className="btn-ghost p-1.5"
          title="Copy"
          aria-label="Copy password"
          disabled={!value}
          onClick={() => void copyToClipboard(value, "Password copied")}
        >
          <Copy size={16} />
        </button>
      </div>
    </div>
  );
}
