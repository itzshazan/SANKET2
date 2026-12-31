import React, { useEffect, useRef, useState } from 'react';
import Brand from '../../components/Brand.jsx';
import { IconMap, IconCloudRain, IconActivity, IconMapPin, IconCamera } from '../../components/icons.jsx';
import { useLiveDistricts } from '../../data/useLiveDistricts.js';
import { SEVERITY } from '../../data/catalog.js';
import { module1Api } from '../../services/module1Api.js';
import { Hero, Workflow, SignalGrid, Tablet, Action, ArrowUpRight, homeAssets, media, jump } from './Story.jsx';
import { useLandingMotion } from './useLandingMotion.js';
import './home.css';

const links = [
  ['How it works', 'how'],
  ['Use cases', 'use-cases'],
  ['District watch', 'live'],
  ['FAQ', 'faq'],
];

function Header({ onDashboard, goTo, signedIn }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);
  function navigate(id) {
    setOpen(false);
    jump(id);
  }
  return (
    <header
      className={'sn-nav' + (open ? ' menu-open' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <button className="sn-brand" onClick={() => navigate('start')} aria-label="SANKET home">
        <Brand />
      </button>
      <nav id="home-menu" aria-label="Homepage">
        {links.map(([name, id]) => (
          <button key={id} onClick={() => navigate(id)}>
            {name}
            <i aria-hidden="true"><ArrowUpRight /></i>
          </button>
        ))}
        {!signedIn && (
          <button className="sn-login" onClick={() => goTo('login')}>
            Log in
            <i aria-hidden="true"><ArrowUpRight /></i>
          </button>
        )}
      </nav>
      <button
        className="sn-menu"
        ref={menuButton}
        aria-expanded={open}
        aria-controls="home-menu"
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" />
      </button>
      <button className="sn-nav-cta" onClick={onDashboard}>
        Open dashboard
      </button>
    </header>
  );
}

const layers = [
  [
    'Observation',
    'Rain and terrain',
    'Hourly weather, soil moisture and elevation describe conditions at monitored hotspots.',
  ],
  [
    'Risk model',
    'One level per slope',
    'Regional thresholds and model confidence help officers see which places need a closer look.',
  ],
  [
    'Field response',
    'Evidence from the road',
    'Teams record a location, add a photo and bring their observation into the incident log.',
  ],
];

function Platform({ goTo, live }) {
  const sample = live.list.find((d) => d.weather_status === 'live') ?? live.list[0];
  const fields = sample && {
    name: sample.name,
    level: sample.level,
    ratio: sample.ratio,
    governing_hotspot: sample.governing_hotspot,
    governing_window: sample.governing_window,
    confidence: sample.confidence,
    weather_status: sample.weather_status,
  };
  return (
    <section id="platform" data-tone="green" className="sn-green sn-pad">
      <div className="sn-contours" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} style={{ '--step': i }} />
        ))}
      </div>
      <div className="sn-wrap">
        <h2>
          The warning system
          <br />
          behind the map.
        </h2>
        <p className="sn-lead">
          SANKET connects what is happening on the hillside with the next decision in the district
          office.
        </p>
        <div className="sn-layers">
          {layers.map(([tag, title, body], i) => (
            <article key={tag}>
              <div className="sn-label">
                {tag}
                <span>0{i + 1}</span>
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
        <div className="sn-data">
          <div>
            <h3>Inside a district reading.</h3>
            <p>Each reading pairs a warning level with the rainfall window that determined it.</p>
            <h4>Inputs</h4>
            <div className="sn-chips inputs">
              {['Hourly rainfall', 'Soil moisture', 'Slope', 'Elevation', 'Regional threshold'].map(
                (x) => (
                  <span key={x}>{x}</span>
                ),
              )}
            </div>
            <h4>Explore in SANKET</h4>
            <div className="sn-chips">
              {[
                ['Live monitor', 'monitor'],
                ['3D globe', 'tactical-3d'],
                ['Historical replay', 'history'],
                ['Data & model', 'data-model'],
              ].map(([label, route]) => (
                <button key={route} onClick={() => goTo(route)}>
                  {label} <ArrowUpRight />
                </button>
              ))}
            </div>
          </div>
          <div className="sn-code">
            <div>
              District API{' '}
              <span>
                {sample ? (live.error ? 'Last available' : sample.name) : 'Response fields'}
              </span>
            </div>
            <code>GET /api/v1/module1/districts-live</code>
            {fields ? (
              <pre>{JSON.stringify(fields, null, 2)}</pre>
            ) : (
              <dl>
                {[
                  ['level', 'warning band'],
                  ['ratio', 'rain ÷ threshold'],
                  ['governing_window', 'rainfall period'],
                  ['confidence', 'model estimate'],
                  ['weather_status', 'data freshness'],
                ].map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Evidence({ goTo }) {
  return (
    <section id="accuracy" className="sn-evidence" data-tone="white">
      <div className="sn-evidence-panel sn-pad">
        <div className="sn-wrap">
          <div className="sn-centered">
            <span className="sn-label">✦ &nbsp; Model evidence</span>
            <h2>Why this warning?</h2>
            <p>
              Trace a district reading back to its source, its threshold and the model’s test results.
            </p>
          </div>
          <div className="sn-bento">
            <article>
              <h3>Rainfall in context</h3>
              <p>
                A short burst and a week of rain can affect a slope differently. SANKET compares the
                accumulated rain with the threshold for its region.
              </p>
              <div className="sn-flow">
                <span>
                  <IconCloudRain />
                  Hourly rain
                </span>
                <i aria-hidden="true"><b /></i>
                <span>
                  <IconActivity />
                  <IconActivity className="sn-threshold-trace" aria-hidden="true" />
                  Threshold
                </span>
                <i aria-hidden="true"><b /></i>
                <span>
                  <IconMapPin className="sn-risk-pin" />
                  Risk level
                </span>
              </div>
            </article>
            <article>
              <h3>Tested on later events</h3>
              <p>
                Historical backtesting shows where a warning would have appeared and which events were
                missed.
              </p>
              <button className="sn-under" onClick={() => goTo('history')}>
                View historical analysis <ArrowUpRight />
              </button>
            </article>
            <article>
              <h3>Sources in view</h3>
              <p>Open the model report for training records, evaluation charts and known limits.</p>
              <button className="sn-under" onClick={() => goTo('data-model')}>
                See the model report <ArrowUpRight />
              </button>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}

const cases = [
  [
    'District monitoring',
    'Know which slope to watch.',
    'District officers can find hotspots above their regional rainfall threshold and inspect the reason behind each level.',
    ['District officers', 'Rainfall', 'Hotspots'],
    'overview',
    media + 'district-officers.webp',
    'District officers reviewing a terrain map',
  ],
  [
    'Field reporting',
    'Keep the evidence close.',
    'Capture a photo and its GPS location in the field. Reports wait on the phone when reception drops and sync when service returns.',
    ['Field teams', 'Photo + GPS', 'Offline reports'],
    'field-officer',
    homeAssets + 'reporting/officer.webp',
    'Field officer photographing a blocked road',
  ],
  [
    'Historical analysis',
    'Replay a past event.',
    'Trace the rainfall and model response leading up to a recorded landslide, hour by hour.',
    ['Planners', 'Backtesting', 'Lead time'],
    'history',
    homeAssets + 'history-replay.jpg',
    'Rainfall, threshold ratio and model confidence before the Mundakkai–Chooralmala debris flow',
  ],
  [
    'Road blockage',
    'Measure the obstruction.',
    'Drag across the Kentucky Route 8 sample to compare the photo with the model’s road and debris overlay.',
    ['Road inspection', 'Field photo', 'Segmentation'],
    'road-blockage',
    null,
    '',
  ],
  [
    'Infrastructure',
    'Plan around the terrain.',
    'See where infrastructure sits in relation to monitored slopes and district risk.',
    ['Planning teams', 'Infrastructure', 'Districts'],
    'infra',
    media + 'planners.webp',
    'Planning team examining a hillside map',
  ],
];
function Comparison() {
  const [percent, setPercent] = useState(50);
  return (
    <figure className="sn-comparison">
      <div style={{ '--split': percent + '%' }}>
        <img
          loading="lazy"
          src={media + 'kentucky-road-before.webp'}
          alt="Mud and fallen trees on Kentucky Route 8"
        />
        <img
          loading="lazy"
          src={media + 'kentucky-road-analysis.webp'}
          alt="Model segmentation of road and debris"
        />
        <i aria-hidden="true">
          <b>↔</b>
        </i>
        <input
          aria-label="Percentage of road analysis visible"
          type="range"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
      </div>
      <figcaption>Saved model estimate · 67% blocked</figcaption>
    </figure>
  );
}
function UseCases({ goTo }) {
  return (
    <section id="use-cases" className="sn-pad sn-white" data-tone="white">
      <div className="sn-wrap">
        <h2>One platform. Many uses.</h2>
        <p className="sn-lead">
          From the district desk to a blocked mountain road, each team sees the evidence it needs.
        </p>
        <div className="sn-cases">
          {cases.map(([tag, title, body, tags, route, file, alt], i) => (
            <article key={route} className={'sn-case case-' + i} style={{ '--order': i }}>
              <div>
                <strong>{tag}</strong>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                  <div className="sn-chips">
                    {tags.map((x) => (
                      <span key={x}>{x}</span>
                    ))}
                  </div>
                  <button className="sn-under" onClick={() => goTo(route)}>
                    Explore {tag.toLowerCase()} <ArrowUpRight />
                  </button>
                </div>
              </div>
              <div className="sn-case-console">
                <Tablet label={tag}>
                  {file ? <img loading="lazy" src={file} alt={alt} /> : <Comparison />}
                  {route === 'field-officer' && (
                    <button className="sn-replay-report" onClick={() => jump('field-reporting', 'instant')}>
                      <IconCamera aria-hidden="true" /> See the reporting steps
                    </button>
                  )}
                </Tablet>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Readings({ live, card, road, goTo }) {
  const districts = [...live.list].sort(
    (a, b) => SEVERITY[b.level] - SEVERITY[a.level] || (b.ratio || 0) - (a.ratio || 0),
  );
  const stale = districts.filter((d) => d.weather_status === 'stale').length;
  const unavailable = districts.filter((d) => d.weather_status === 'unavailable').length;
  const stats = [
    [live.data ? districts.length : null, 'Districts monitored'],
    [
      live.data
        ? districts.filter((d) => ['watch', 'warning', 'danger'].includes(d.level)).length
        : null,
      'At Watch or higher',
    ],
    [card?.evaluation?.time_split?.model?.roc_auc, 'Test ROC-AUC'],
    [road?.validation?.summary?.blocked_detected, 'Blocked samples detected'],
  ];
  return (
    <section id="live" data-tone="mist" className="sn-pad sn-mist">
      <div className="sn-wrap">
        <h2>The district watch.</h2>
        <div className="sn-stats">
          {stats.map(([v, label]) => (
            <div key={label}>
              <b>{v ?? '—'}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="sn-note" role="status">
          {live.data
            ? (live.error ? 'Last available readings' : 'Latest district readings') +
              (live.data.updated_at ? ' · ' + new Date(live.data.updated_at).toLocaleString() : '')
            : live.loading
              ? 'Checking district conditions…'
              : 'Live district readings are unavailable.'}
          {stale > 0 &&
            ' · Stale weather data in ' + stale + (stale === 1 ? ' district' : ' districts')}
          {unavailable > 0 &&
            ' · Weather unavailable in ' +
              unavailable +
              (unavailable === 1 ? ' district' : ' districts')}
          {live.error && (
            <button className="sn-inline" disabled={live.loading} onClick={() => live.refresh()}>
              {live.loading ? 'Checking…' : 'Try again'}
            </button>
          )}
        </p>
        {districts.length > 0 && (
          <div className="sn-districts">
            {districts.slice(0, 6).map((d) => (
              <button key={d.id} onClick={() => goTo('monitor', { districtId: d.id })}>
                <b>{d.name}</b>
                <span data-level={d.level}>{d.level || 'Unknown'} <ArrowUpRight /></span>
                <small>
                  Rain / threshold {Number.isFinite(d.ratio) ? d.ratio.toFixed(2) + '×' : '—'} ·
                  Confidence{' '}
                  {Number.isFinite(d.confidence) ? Math.round(d.confidence * 100) + '%' : '—'}
                  {d.weather_status === 'stale' && ' · Stale weather'}
                  {d.weather_status === 'unavailable' && ' · Weather unavailable'}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className="sn-banner">
          <div>
            <h3>Look closer at a district.</h3>
            <p>Explore its hotspots, rainfall history and warning levels.</p>
          </div>
          <Action secondary onClick={() => goTo('monitor')}>
            Open live monitor
          </Action>
        </div>
      </div>
    </section>
  );
}

const questions = [
  [
    'What is SANKET?',
    'SANKET helps district officers monitor rainfall and terrain at landslide hotspots, review model confidence and investigate field reports.',
  ],
  [
    'Where does the data come from?',
    'Weather comes from Open-Meteo and ECMWF. Terrain and vegetation come from Copernicus and Sentinel-2. Historical events include records from GSI, NASA and the Kerala inventory.',
  ],
  [
    'How is a warning level decided?',
    'SANKET compares accumulated rainfall with the applicable regional threshold and checks slope. Open a district to inspect the ratios and the current level.',
  ],
  [
    'How is accuracy evaluated?',
    'The model report includes held-out test results, calibration and confusion matrices. Historical replay shows how the system responds to individual past events.',
  ],
  [
    'Can a field team report offline?',
    'The field officer view queues reports on the phone when the network is unavailable and sends them when connectivity returns.',
  ],
  [
    'What does the coloured road overlay show?',
    'The green area marks visible road and the red area marks debris. The percentage is an estimate from the photograph. A field team still needs to check the site.',
  ],
  [
    'Who can open the dashboard?',
    'District and field officers sign in with an approved account. Your role determines which tools you can open.',
  ],
  [
    'Is this an official warning?',
    'SANKET provides decision support. Follow official warnings and local authorities for emergency instructions.',
  ],
];

function Closing({ goTo, onDashboard }) {
  const cols = [
    [
      'Explore',
      [
        ['How it works', '#how'],
        ['Platform', '#platform'],
        ['Model evidence', '#accuracy'],
        ['Use cases', '#use-cases'],
        ['FAQ', '#faq'],
      ],
    ],
    [
      'Monitor',
      [
        ['Overview', 'overview'],
        ['Live monitor', 'monitor'],
        ['3D tactical globe', 'tactical-3d'],
        ['Alerts', 'alerts'],
      ],
    ],
    [
      'Analyse',
      [
        ['Historical analysis', 'history'],
        ['Road blockage', 'road-blockage'],
        ['Satellite scars', 'satellite-scars'],
        ['Data & model', 'data-model'],
      ],
    ],
    [
      'Field tools',
      [
        ['Field officer', 'field-officer'],
        ['Infrastructure', 'infra'],
        ['Reports', 'reports'],
      ],
    ],
  ];
  return (
    <>
      <section id="faq" className="sn-pad sn-mist" data-tone="mist">
        <div className="sn-wrap sn-faq">
          <div>
            <h2>
              Questions,
              <br />
              answered.
            </h2>
            <p>
              For a closer look at the evidence, open the{' '}
              <button className="sn-inline" onClick={() => goTo('data-model')}>
                model report
              </button>
              .
            </p>
          </div>
          <div>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <b aria-hidden="true">+</b>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="sn-pad sn-green sn-close" data-tone="green">
        <div className="sn-centered">
          <span className="sn-label">✦ &nbsp; District operations</span>
          <h2>
            Start with
            <br />
            your district.<sup>✦</sup>
          </h2>
          <p>Open the map and follow a hotspot from rainfall to field evidence.</p>
          <div className="sn-entry">
            <IconMap />
            <strong>SANKET district dashboard</strong>
            <Action onClick={onDashboard}>Open dashboard</Action>
          </div>
        </div>
      </section>
      <footer data-tone="white">
        <div className="sn-wrap">
          <div className="sn-foot-cols">
            <div>
              <Brand />
              <p>
                Landslide early warning for India. Rainfall, terrain and field reports in one
                district view.
              </p>
            </div>
            {cols.map(([title, items]) => (
              <div key={title}>
                <h3>{title}</h3>
                {items.map(([name, id]) => (
                  <button
                    key={id}
                    onClick={() => (id.startsWith('#') ? jump(id.slice(1)) : goTo(id))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p className="sn-sources">
            Data sources include Open-Meteo, ECMWF, Copernicus, Sentinel-2, GSI and NASA. Himalayan
            relief from{' '}
            <a href={media + 'terrain-source.txt'} target="_blank" rel="noreferrer">
              Mapzen Terrain Tiles · USGS and NOAA
            </a>
            .
          </p>
          <div className="sn-signature" aria-hidden="true">
            <span>SANKET</span>
          </div>
          <div className="sn-footnote">
            <span>© {new Date().getFullYear()} SANKET</span>
            <span>Decision support · Follow official warnings from IMD, NDMA and GSI.</span>
          </div>
        </div>
      </footer>
    </>
  );
}

function FieldGuide({ hint }) {
  const [manual, setManual] = useState(null);
  const [peek, setPeek] = useState(false);
  // Briefly show each new desktop hint. A user choice persists across sections.
  useEffect(() => {
    if (
      !hint ||
      manual !== null ||
      !window.matchMedia('(min-width: 1100px)').matches
    )
      return;
    setPeek(true);
    const timer = window.setTimeout(() => setPeek(false), 3500);
    return () => window.clearTimeout(timer);
  }, [hint, manual]);
  const expanded = manual ?? peek;
  return (
    <aside className="sn-guide">
      <button
        aria-expanded={expanded}
        aria-controls="sn-guide-text"
        aria-label="Field guide"
        onClick={() => setManual(!expanded)}
      >
        <span className="sn-guide-face" aria-hidden="true">
          <span className="sn-eyes" />
        </span>
      </button>
      <p id="sn-guide-text" hidden={!expanded}>
        {hint}
      </p>
    </aside>
  );
}

export default function Home({ goTo, onDashboard, signedIn }) {
  const root = useRef(null);
  const live = useLiveDistricts();
  const [card, setCard] = useState(null);
  const [road, setRoad] = useState(null);
  useEffect(() => {
    let active = true;
    module1Api.getModelCard().then((x) => active && setCard(x));
    module1Api.getRoadBlockageModel().then((x) => active && setRoad(x));
    return () => {
      active = false;
    };
  }, []);
  const [hint, setHint] = useState('');
  const [active, setActive] = useState(0);
  useLandingMotion(root, setHint, setActive);
  // The lazy homepage can mount after React Router has tried to restore a fragment.
  useEffect(() => {
    if (!window.location.hash || window.scrollY !== 0) return;
    const id = window.location.hash.slice(1);
    if (root.current.contains(document.getElementById(id))) jump(id, 'instant');
  }, []);
  return (
    <main className="sn-home" ref={root}>
      <Header {...{ onDashboard, goTo, signedIn }} />
      <Hero {...{ onDashboard, live, active, setActive, goTo }} />
      <Workflow />
      <Platform goTo={goTo} live={live} />
      <Evidence goTo={goTo} />
      <UseCases goTo={goTo} />
      <Readings {...{ live, card, road, goTo }} />
      <SignalGrid />
      <Closing {...{ goTo, onDashboard }} />
      <FieldGuide hint={hint} />
      <button className="sn-float" onClick={onDashboard}>
        <span><ArrowUpRight /></span> Open dashboard
      </button>
    </main>
  );
}
