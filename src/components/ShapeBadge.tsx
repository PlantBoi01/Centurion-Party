import React from 'react';
import { PlayerShape } from '../types/game';

interface ShapeBadgeProps {
  shape: PlayerShape;
  color: string;
  size?: number;
  strokeColor?: string;
  className?: string;
}

export const ShapeBadge: React.FC<ShapeBadgeProps> = ({
  shape,
  color,
  size = 16,
  strokeColor = '#0F172A',
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {shape === 'square' ? (
        <rect
          x="3.5"
          y="3.5"
          width="17"
          height="17"
          rx="3.5"
          fill={color}
          stroke={strokeColor}
          strokeWidth="2"
        />
      ) : shape === 'triangle' ? (
        <polygon
          points="12,3 21.5,20 2.5,20"
          fill={color}
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : shape === 'diamond' ? (
        <polygon
          points="12,2 22,12 12,22 2,12"
          fill={color}
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : shape === 'hexagon' ? (
        <polygon
          points="12,2 20.5,7 20.5,17 12,22 3.5,17 3.5,7"
          fill={color}
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : shape === 'star' ? (
        <polygon
          points="12,2 14.9,8.3 21.8,9.1 16.6,13.8 18,20.7 12,17.2 6,20.7 7.4,13.8 2.2,9.1 9.1,8.3"
          fill={color}
          stroke={strokeColor}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      ) : (
        <circle
          cx="12"
          cy="12"
          r="9"
          fill={color}
          stroke={strokeColor}
          strokeWidth="2"
        />
      )}
    </svg>
  );
};
