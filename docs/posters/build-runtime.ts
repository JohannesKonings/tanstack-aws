/** Runtime architecture poster for tanstack-aws. Layout is in this file; look is poster.css. */
import path from 'node:path';
import { card, type Edge, icon, type LegendItem, type Node, page, root } from './posterlib.ts';

const nodes: Node[] = [
  [
    'u1',
    20,
    330,
    'Res_User_48_Dark.svg',
    'Webapp visitor',
    'Browser · tanstack-aws-examples.com (prod)',
    '#F5C542',
    'actor',
  ],
  [
    'u2',
    20,
    470,
    'Res_Authenticated-User_48_Dark.svg',
    'Admin user',
    'Browser · admin.tanstack-aws-examples.com (prod)',
    '#FFA45C',
    'actor',
  ],
  [
    'waf',
    296,
    222,
    'Arch_AWS-WAF_64.svg',
    'AWS WAF',
    'Console-managed WebACL · public app on main/prod',
    '#FF5C7A',
    'aws',
  ],
  [
    'cf',
    296,
    400,
    'Arch_Amazon-CloudFront_64.svg',
    'Amazon CloudFront',
    'One distribution per app · HTTP/3',
    '#A27BFF',
    'aws',
    true,
  ],
  [
    's3',
    572,
    228,
    'Arch_Amazon-Simple-Storage-Service_64.svg',
    'Amazon S3',
    'Private assets bucket · /assets/* via OAC',
    '#8BD450',
    'aws',
    true,
  ],
  [
    'apigw',
    572,
    400,
    'Arch_Amazon-API-Gateway_64.svg',
    'Amazon API Gateway',
    'Regional REST API · response streaming',
    '#C08BFF',
    'aws',
    true,
  ],
  [
    'ssr',
    830,
    400,
    'Arch_AWS-Lambda_64.svg',
    'AWS Lambda',
    'TanStack Start SSR · Node.js 26.x · 2048 MB',
    '#FF9900',
    'aws',
    true,
  ],
  [
    'bedrock',
    1088,
    228,
    'Arch_Amazon-Bedrock_64.svg',
    'Amazon Bedrock',
    'Nova Pro · ConverseStream (TanChat demo)',
    '#2EE6A8',
    'aws',
  ],
  [
    'cw',
    1088,
    400,
    'Arch_Amazon-CloudWatch_64.svg',
    'Amazon CloudWatch',
    'Bedrock token metrics · logs',
    '#FF4FA3',
    'aws',
  ],
  [
    'events',
    572,
    584,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Events table · change log, 1 h TTL',
    '#38BDF8',
    'aws',
  ],
  [
    'ddb',
    830,
    584,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Todos + Persons · on-demand, stream on Persons',
    '#7C8CFF',
    'aws',
  ],
  [
    'aurora',
    1088,
    584,
    'Arch_Amazon-Aurora_64.svg',
    'Amazon Aurora',
    'Shared PostgreSQL Serverless v2 · Data API',
    '#E05CFF',
    'aws',
  ],
  [
    'proc',
    701,
    756,
    'Arch_AWS-Lambda_64.svg',
    'AWS Lambda',
    'stream-to-events processor · Node.js 26.x',
    '#22D3EE',
    'aws',
  ],
];

const colors = new Map<string, string>([
  ['1A', '#F5C542'],
  ['1B', '#FFA45C'],
  ['2', '#FF5C7A'],
  ['3', '#8BD450'],
  ['4', '#B48CFF'],
  ['5', '#FF9900'],
  ['6', '#7C8CFF'],
  ['7', '#E05CFF'],
  ['8', '#2EE6A8'],
  ['9', '#FF4FA3'],
  ['10', '#22D3EE'],
  ['11', '#38BDF8'],
]);

const edges: Edge[] = [
  [
    '1A',
    [
      [210, 376],
      [268, 376],
      [268, 431],
      [296, 431],
    ],
    [228, 376],
    true,
    false,
  ],
  [
    '1B',
    [
      [210, 516],
      [268, 516],
      [268, 461],
      [296, 461],
    ],
    [228, 516],
    true,
    false,
  ],
  [
    '2',
    [
      [401, 314],
      [401, 400],
    ],
    [401, 357],
    true,
    false,
  ],
  [
    '3',
    [
      [506, 414],
      [516, 414],
      [516, 274],
      [572, 274],
    ],
    [550, 274],
    true,
    false,
  ],
  [
    '4',
    [
      [506, 446],
      [572, 446],
    ],
    [550, 446],
    true,
    false,
  ],
  [
    '5',
    [
      [782, 446],
      [830, 446],
    ],
    [806, 446],
    true,
    false,
  ],
  [
    '6',
    [
      [935, 492],
      [935, 584],
    ],
    [935, 538],
    true,
    true,
  ],
  [
    '7',
    [
      [1012, 492],
      [1012, 544],
      [1193, 544],
      [1193, 584],
    ],
    [1110, 544],
    true,
    false,
  ],
  [
    '8',
    [
      [1012, 400],
      [1012, 274],
      [1088, 274],
    ],
    [1012, 337],
    true,
    false,
  ],
  [
    '9',
    [
      [1040, 446],
      [1088, 446],
    ],
    [1064, 446],
    true,
    false,
  ],
  [
    '10',
    [
      [995, 676],
      [995, 802],
      [911, 802],
    ],
    [995, 740],
    true,
    false,
  ],
  [
    '10',
    [
      [730, 756],
      [730, 676],
    ],
    [730, 716],
    true,
    false,
  ],
  [
    '11',
    [
      [830, 478],
      [806, 478],
      [806, 630],
      [782, 630],
    ],
    [806, 556],
    true,
    true,
  ],
];

const legend: LegendItem[] = [
  [
    '1A',
    'Public request',
    "A visitor's browser calls the Webapp CloudFront distribution (tanstack-aws-examples.com on prod).",
  ],
  [
    '1B',
    'Admin request',
    'Webapp admin has its own distribution (admin.tanstack-aws-examples.com on prod) on the same data.',
  ],
  [
    '2',
    'Filter',
    'On main/prod the public distribution carries the console-managed WAF WebACL; admin has none.',
  ],
  [
    '3',
    'Static assets',
    'CloudFront serves /assets/* from the private S3 bucket through Origin Access Control, cached.',
  ],
  [
    '4',
    'SSR origin',
    'All other paths go uncached and uncompressed to the regional REST API, so streams are not buffered.',
  ],
  [
    '5',
    'Render',
    'API Gateway invokes the WebappServer Lambda (index.handler) with response streaming.',
  ],
  ['6', 'App data', 'Server functions read and write the Todos and Persons tables in DynamoDB.'],
  [
    '7',
    'Relational data',
    'Aurora queries run over the RDS Data API with the shared cluster secret; each stage gets its own database.',
  ],
  [
    '8',
    'AI chat',
    'The TanChat demo streams answers from Amazon Bedrock (Nova Pro) via ConverseStream.',
  ],
  [
    '9',
    'Budget check',
    "The server reads today's Bedrock token metrics from CloudWatch to enforce a daily budget.",
  ],
  [
    '10',
    'Capture changes',
    'The Persons table stream triggers stream-to-events, which writes change events to the Events table.',
  ],
  [
    '11',
    'Live sync',
    '/api/persons-stream reads the Events table and pushes Server-Sent Events back to the browser.',
  ],
];

const layout = `
.cloud { left: 244px; top: 150px; width: 1092px; height: 840px; }
.cloudlbl { left: 256px; top: 160px; }
.edge-lbl { left: 300px; top: 200px; }
.region { left: 528px; top: 194px; width: 784px; height: 688px; }
.regionlbl { left: 528px; top: 194px; }
.key { left: 1040px; top: 852px; }
`;

const body = `
<div class="cloud"></div>
<div class="cloudlbl"><img src="${icon('AWS-Cloud-logo_32_Dark.svg')}"/><b>AWS Cloud</b><span class="muted">· your AWS account</span></div>
<div class="edge-lbl">Global · CloudFront edge</div>
<div class="region"></div>
<div class="regionlbl"><img src="${icon('Region_32.svg')}"/><b>Region</b><span class="muted">us-east-2 (WORKLOAD_REGION in lib/workload-region.ts)</span></div>
<div class="key"><span class="chip">×2</span>one per app: Webapp &amp; Webapp admin</div>
${nodes.map((node) => card(node)).join('')}
`;

const iac = `<img src="${icon('Arch_AWS-Cloud-Development-Kit_64.svg')}"/><img src="${icon('Arch_AWS-CloudFormation_64.svg')}"/>
<div><div class="t">Infrastructure as code</div><div class="s">One AWS CDK (TypeScript) stack, TanstackAwsStack-&lt;stage&gt;, deployed by AWS CloudFormation · scoped IAM grants, checked by cdk-nag · deploy-time custom resource creates and migrates the stage Aurora database</div></div>`;

page({
  title: 'TanStack AWS · Runtime Architecture',
  subtitle:
    'Two TanStack Start apps (Webapp + Webapp admin) on CloudFront, API Gateway and Lambda, sharing DynamoDB, Aurora and Bedrock',
  pillHtml: 'AWS CDK · <b>main @ 484b0c6</b>',
  layoutCss: layout,
  body,
  edges,
  colors,
  legend,
  legendSplit: 6,
  liHeight: 58,
  iacHtml: iac,
  iacBox: 'left: 276px; top: 900px; width: 1036px;',
  sepTop: 1018,
  howTop: 1036,
  colsTop: 1082,
  out: path.join(root, 'tanstack-aws-architecture.html'),
});
