/** TanStack DB + DynamoDB implementation poster. Layout is in this file; look is poster.css. */
import path from 'node:path';
import { card, type Edge, icon, type LegendItem, type Node, page, root } from './posterlib.ts';

const nodes: Node[] = [
  ['react', 34, 214, null, 'React components', 'useLiveQuery in useDbPersons', '#F5C542', 'code'],
  [
    'coll',
    34,
    322,
    null,
    'TanStack DB collections',
    '5 query collections · eager sync',
    '#8BD450',
    'code',
  ],
  ['qc', 34, 430, null, 'QueryClient', 'queryCollectionOptions · queryFn', '#A27BFF', 'code'],
  ['sse', 34, 538, null, 'useSseSync', 'EventSource /api/persons-stream', '#38BDF8', 'code'],
  [
    'sfn',
    470,
    300,
    null,
    'createServerFn',
    'GET fetch* · POST create/update/delete',
    '#FF9900',
    'code',
  ],
  ['edb', 470, 404, null, 'ElectroDB', '5 entities · service persons · v1', '#FFA45C', 'code'],
  [
    'doc',
    470,
    508,
    null,
    'Document Client',
    'DynamoDBDocumentClient from SDK v3',
    '#C08BFF',
    'code',
  ],
  [
    'sseapi',
    470,
    612,
    null,
    '/api/persons-stream',
    'SSE · polls Events every 500 ms',
    '#22D3EE',
    'code',
  ],
  [
    'ddb',
    768,
    276,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Persons table · on-demand · stream',
    '#7C8CFF',
    'aws',
  ],
  [
    'proc',
    768,
    444,
    'Arch_AWS-Lambda_64.svg',
    'AWS Lambda',
    'stream-to-events · Node.js 26.x',
    '#22D3EE',
    'aws',
  ],
  [
    'events',
    768,
    612,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Events table · pk EVENTS · 1 h TTL',
    '#38BDF8',
    'aws',
  ],
];

const colors = new Map<string, string>([
  ['1', '#F5C542'],
  ['2', '#A27BFF'],
  ['3', '#8BD450'],
  ['4', '#FF9900'],
  ['5', '#FFA45C'],
  ['6', '#C08BFF'],
  ['7', '#7C8CFF'],
  ['8', '#22D3EE'],
  ['9', '#38BDF8'],
]);

const edges: Edge[] = [
  [
    '1',
    [
      [139, 306],
      [139, 322],
    ],
    [139, 314],
    true,
    true,
  ],
  [
    '2',
    [
      [139, 414],
      [139, 430],
    ],
    [139, 422],
    true,
    true,
  ],
  [
    '3',
    [
      [244, 368],
      [360, 368],
      [360, 346],
      [470, 346],
    ],
    [352, 368],
    true,
    true,
  ],
  [
    '4',
    [
      [575, 392],
      [575, 404],
    ],
    [575, 398],
    true,
    false,
  ],
  [
    '5',
    [
      [575, 496],
      [575, 508],
    ],
    [575, 502],
    true,
    false,
  ],
  [
    '6',
    [
      [680, 554],
      [724, 554],
      [724, 322],
      [768, 322],
    ],
    [724, 430],
    true,
    false,
  ],
  [
    '7',
    [
      [873, 368],
      [873, 444],
    ],
    [873, 406],
    true,
    false,
  ],
  [
    '8',
    [
      [873, 536],
      [873, 612],
    ],
    [873, 574],
    true,
    false,
  ],
  [
    '9',
    [
      [768, 658],
      [710, 658],
      [710, 658],
      [680, 658],
    ],
    [730, 658],
    true,
    false,
  ],
  [
    '9',
    [
      [470, 658],
      [300, 658],
      [300, 584],
      [244, 584],
    ],
    [300, 620],
    true,
    false,
  ],
];

const legend: LegendItem[] = [
  [
    '1',
    'Local query',
    'Components call useLiveQuery on the five collections (persons, addresses, bank accounts, contacts, employments).',
  ],
  [
    '2',
    'Load via Query',
    "queryCollectionOptions runs each collection's queryFn through the shared QueryClient.",
  ],
  [
    '3',
    'Server functions',
    'queryFn and onInsert/onUpdate/onDelete call createServerFn. on* no-ops when isFromSse() is true.',
  ],
  [
    '4',
    'ElectroDB',
    'Server functions call the matching entity. Attributes are derived from the Zod schemas.',
  ],
  ['5', 'Document Client', 'ElectroDB talks to DynamoDB through DynamoDBDocumentClient.'],
  ['6', 'Single table', 'Person and related items share the Persons table. Lists go through GSI1.'],
  ['7', 'Capture changes', 'Persons stream (NEW_AND_OLD_IMAGES) invokes stream-to-events.'],
  [
    '8',
    'Event log',
    'The processor writes INSERT/MODIFY/REMOVE events, sk timestamp#ULID, TTL 1 hour.',
  ],
  [
    '9',
    'Live sync',
    'The SSR Lambda polls Events, streams SSE, and useSseSync applies the change without writing back.',
  ],
];

const layout = `
.browser { left: 20px; top: 168px; width: 250px; height: 490px; }
.browserlbl { left: 32px; top: 178px; }
.cloud { left: 292px; top: 156px; width: 1044px; height: 748px; }
.cloudlbl { left: 304px; top: 166px; }
.region { left: 444px; top: 210px; width: 868px; height: 666px; }
.regionlbl { left: 456px; top: 218px; }
.lam { left: 456px; top: 256px; width: 248px; height: 468px; }
.lamlbl { left: 468px; top: 266px; }
.keys { left: 1004px; top: 276px; width: 284px; height: 300px; }
`;

const body = `
<div class="browser"></div>
<div class="browserlbl">Browser / Client</div>
<div class="cloud"></div>
<div class="cloudlbl"><img src="${icon('AWS-Cloud-logo_32_Dark.svg')}"/><b>AWS Cloud</b><span class="muted">· your AWS account</span></div>
<div class="region"></div>
<div class="regionlbl"><img src="${icon('Region_32.svg')}"/><b>Region</b><span class="muted">us-east-2</span></div>
<div class="lam"></div>
<div class="lamlbl"><img src="${icon('Arch_AWS-Lambda_64.svg')}"/>AWS Lambda · Webapp SSR · Node.js 26.x</div>
${nodes.map((node) => card(node)).join('')}
<div class="keys">
  <h3>Persons table keys (ElectroDB 3)</h3>
  <div class="h">Sort key</div>
  <div class="k">Person &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;$person_1</div>
  <div class="k">Address &nbsp;&nbsp;&nbsp;&nbsp;$address_1#id_…</div>
  <div class="k">BankAccount $bankaccount_1#id_…</div>
  <div class="k">ContactInfo $contactinfo_1#id_…</div>
  <div class="k">Employment &nbsp;$employment_1#id_…</div>
  <div class="h">Partition key</div>
  <div class="k">Contains the person id</div>
  <div class="k">(Person: id · others: personId)</div>
  <div class="h">GSI1 (ALL projection)</div>
  <div class="k">gsi1pk PERSONS · ADDRESSES ·</div>
  <div class="k">BANKACCOUNTS · CONTACTS · EMPLOYMENTS</div>
</div>
`;

const iac = `<img src="${icon('Arch_AWS-Cloud-Development-Kit_64.svg')}"/><img src="${icon('Arch_AWS-CloudFormation_64.svg')}"/>
<div><div class="t">Infrastructure as code</div><div class="s">DatabasePersons: pk/sk, GSI1, stream NEW_AND_OLD_IMAGES, on-demand · EventsTable: pk/sk, TTL on ttl · StreamToEventsProcessor on the Persons stream · same SSR Lambda serves createServerFn and /api/persons-stream</div></div>`;

page({
  title: 'TanStack AWS · TanStack DB + DynamoDB',
  subtitle:
    'Client collections sync via server functions to a single Persons table; the stream fans out to SSE',
  pillHtml: 'AWS CDK · <b>lambda-web @ 484b0c6</b>',
  layoutCss: layout,
  body,
  edges,
  colors,
  legend,
  legendSplit: 5,
  liHeight: 72,
  iacHtml: iac,
  iacBox: 'left: 292px; top: 920px; width: 1044px;',
  sepTop: 1004,
  howTop: 1022,
  colsTop: 1066,
  out: path.join(root, 'tanstack-db-architecture.html'),
});
