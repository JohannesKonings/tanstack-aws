/** Webapp admin runtime poster. Layout is in this file; look is poster.css. */
import path from 'node:path';
import { card, type Edge, icon, type LegendItem, type Node, page, root } from './posterlib.ts';

const nodes: Node[] = [
  [
    'admin',
    20,
    340,
    'Res_Authenticated-User_48_Dark.svg',
    'Admin user',
    'Browser · admin.tanstack-aws-examples.com (prod)',
    '#FFA45C',
    'actor',
  ],
  [
    'cf',
    280,
    340,
    'Arch_Amazon-CloudFront_64.svg',
    'Amazon CloudFront',
    'HTTP/3 · no WebACL',
    '#A27BFF',
    'aws',
  ],
  [
    's3',
    600,
    220,
    'Arch_Amazon-Simple-Storage-Service_64.svg',
    'Amazon S3',
    'Private assets bucket · /assets/* via OAC',
    '#8BD450',
    'aws',
  ],
  [
    'fn',
    600,
    420,
    'Arch_AWS-Lambda_64.svg',
    'AWS Lambda',
    'Web function · Node.js 24.x · IAM auth',
    '#FF9900',
    'aws',
  ],
  [
    'aurora',
    900,
    420,
    'Arch_Amazon-Aurora_64.svg',
    'Amazon Aurora',
    'Stage database · Data API counts',
    '#E05CFF',
    'aws',
  ],
  [
    'ddb',
    560,
    660,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Todos + Persons · role grant only',
    '#7C8CFF',
    'aws',
  ],
  [
    'events',
    820,
    660,
    'Arch_Amazon-DynamoDB_64.svg',
    'Amazon DynamoDB',
    'Events table · read grant only',
    '#38BDF8',
    'aws',
  ],
  [
    'bedrock',
    1080,
    660,
    'Arch_Amazon-Bedrock_64.svg',
    'Amazon Bedrock',
    'InvokeModel · role grant only',
    '#2EE6A8',
    'aws',
  ],
];

const colors = new Map<string, string>([
  ['1', '#FFA45C'],
  ['2', '#8BD450'],
  ['3', '#FF9900'],
  ['4', '#E05CFF'],
]);

const edges: Edge[] = [
  ['1', [[210, 386], [280, 386]], [245, 386], true, false],
  [
    '2',
    [
      [490, 370],
      [545, 370],
      [545, 266],
      [600, 266],
    ],
    [545, 318],
    true,
    false,
  ],
  [
    '3',
    [
      [490, 410],
      [545, 410],
      [545, 466],
      [600, 466],
    ],
    [545, 438],
    true,
    false,
  ],
  ['4', [[810, 466], [900, 466]], [855, 466], true, false],
];

const legend: LegendItem[] = [
  [
    '1',
    'Admin request',
    'The browser calls this distribution (admin.tanstack-aws-examples.com on prod). It has no WebACL; the pricing-plan WebACL stays on the public webapp.',
  ],
  [
    '2',
    'Static assets',
    'CloudFront serves /assets/* from this app’s private S3 bucket through Origin Access Control, cached.',
  ],
  [
    '3',
    'Web function origin',
    'Every other path goes to the Lambda web function URL. CloudFront signs with origin access control (SigV4 always-amz-auth) and leaves the viewer Authorization header intact. There is no API Gateway.',
  ],
  [
    '4',
    'Stage database',
    'Admin routes read Aurora table counts over the RDS Data API. The function role is also granted the shared DynamoDB tables and Bedrock; those routes do not call them.',
  ],
];

const layout = `
.cloud { left: 244px; top: 150px; width: 1092px; height: 680px; }
.cloudlbl { left: 256px; top: 160px; }
.edge-lbl { left: 300px; top: 200px; }
.region { left: 540px; top: 190px; width: 770px; height: 600px; }
.regionlbl { left: 552px; top: 198px; }
.grants { left: 560px; top: 628px; }
`;

const body = `
<div class="cloud"></div>
<div class="cloudlbl"><img src="${icon('AWS-Cloud-logo_32_Dark.svg')}"/><b>AWS Cloud</b><span class="muted">· your AWS account</span></div>
<div class="edge-lbl">Global · CloudFront edge</div>
<div class="region"></div>
<div class="regionlbl"><img src="${icon('Region_32.svg')}"/><b>Region</b><span class="muted">us-east-2 (WORKLOAD_REGION in lib/workload-region.ts)</span></div>
<div class="grants edge-lbl">Role grants · not on the admin request path</div>
${nodes.map((node) => card(node)).join('')}
`;

const iac = `<img src="${icon('Arch_AWS-Cloud-Development-Kit_64.svg')}"/><img src="${icon('Arch_AWS-CloudFormation_64.svg')}"/>
<div><div class="t">Infrastructure as code</div><div class="s">WorkloadFrontend WebappAdmin in the same TanstackAwsStack-&lt;stage&gt; · web function, CloudFront, S3 · attachProtectedWebAcl false · scoped IAM grants, checked by cdk-nag</div></div>`;

page({
  title: 'TanStack AWS · Webapp admin',
  subtitle:
    'TanStack Start on CloudFront and a Node.js 24 Lambda web function, with no API Gateway and no WebACL',
  pillHtml: 'AWS CDK · <b>Webapp admin</b>',
  layoutCss: layout,
  body,
  edges,
  colors,
  legend,
  legendSplit: 2,
  liHeight: 88,
  iacHtml: iac,
  iacBox: 'left: 276px; top: 860px; width: 1036px;',
  sepTop: 960,
  howTop: 984,
  colsTop: 1036,
  out: path.join(root, 'tanstack-webapp-admin-architecture.html'),
});
