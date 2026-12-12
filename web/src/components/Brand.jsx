import React from 'react';
import { MARK_HEIGHT, MARK_PATH, MARK_WIDTH } from './brandMark.js';
import './brand.css';

// The wordmark takes the text colour set in brand.css, so it stays sharp and can turn white on green.
export default function Brand() {
  return (
    <svg className="sanket-brand" viewBox={`0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`} role="img" aria-label="SANKET">
      <path fill="currentColor" fillRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}
