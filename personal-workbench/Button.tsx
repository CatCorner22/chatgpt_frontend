import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string };

export function Button({ variant = "primary", size, className = "", ...props }: Props) {
  return (
    <button
      data-variant={variant}
      data-size={size}
      className={`action-button ${className}`}
      {...props}
    />
  );
}
