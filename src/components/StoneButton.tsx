import React from 'react';

interface StoneButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'sm' | 'xs' | 'call' | 'level';
  isMuted?: boolean;
  isOnCooldown?: boolean;
}

export const StoneButton: React.FC<StoneButtonProps> = ({
  variant = 'default',
  isMuted = false,
  isOnCooldown = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'sm'
      ? 'stone-btn-sm'
      : variant === 'xs'
        ? 'stone-btn-xs'
        : variant === 'call'
          ? 'stone-btn-call'
          : variant === 'level'
            ? 'stone-btn-level'
            : '';

  const classes = [
    'stone-btn',
    variantClass,
    isMuted ? 'stone-btn-muted' : '',
    isOnCooldown ? 'stone-btn-cooldown' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
};
