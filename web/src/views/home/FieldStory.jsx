import React from 'react';
import './fieldStory.css';

const steps = [
  ['One photo. One report.', 'A field officer spots a blocked road.', 'officer'],
  ['Take the photo.', 'From a safe spot, frame the debris and the road around it.', 'blockage'],
  ['Send the report.', 'Check the location, choose the incident type and send the photo to the district team.'],
  ['On the map.', 'The Chamoli team can open the report from the map and see what’s blocking the road.'],
];

export default function FieldStory({ media, children }) {
  return steps.map(([title, copy, image], i) => (
    <div className="sn-act sn-field-act" key={title}>
      <h2>{title}{i > 0 && <sup aria-hidden="true">✦</sup>}</h2>
      <p>
        {copy}
        {i === 0 && <span className="sn-field-hint"> Tap the phone or scroll to follow along.</span>}
      </p>
      {image && (
        <img className="sn-static-frame" src={media + image + '.webp'} alt="" decoding="async" loading="lazy" />
      )}
      {i > 0 && <canvas className="sn-static-frame sn-field-still" aria-hidden="true" />}
      {i === steps.length - 1 && children}
    </div>
  ));
}
