/* Evidence gate for deterministic production-native C scene lifecycle.
 * The data is untrusted host output, not authenticated compiler proof.
 */
const STEPS=[
  ['start','OK',0,1,0,'n=0',0],
  ['queued_one','QUEUED',0,1,1,'n=0',0],
  ['queued_two','QUEUED',0,1,2,'n=0',0],
  ['drain','OK',2,3,0,'n=2',1],
  ['foreign_denied','STALE',2,3,0,'n=2',1],
  ['queued_before_close','QUEUED',2,3,1,'n=2',1],
  ['closed','OK',2,3,0,'n=2',1],
  ['late_denied','CLOSED_SCENE',2,3,0,'n=2',1],
  ['drain_after_close','OK',2,3,0,'n=2',1]
];
const RE=/^HOST_TRACE\|run=([12])\|step=([a-z_]+)\|result=([A-Z_]+)\|state=(0|2)\|revision=([13])\|pending=([012])\|view=(n=[02])\|fingerprint=([a-f0-9]{16})$/;
function deny(message){throw new TypeError(message);}
export function assessNativeUiLifecycleTrace(raw){
  if(typeof raw!=='string' || raw.length===0 || Buffer.byteLength(raw)>8192 ||
     !raw.endsWith('\n') || raw.includes('\r') || raw.includes('\u0000'))
    deny('trace size or canonical text');
  const lines=raw.slice(0,-1).split('\n');
  if(lines.length!==2*STEPS.length+2) deny('wrong event count');
  if(lines.at(-2)!=='EVIDENCE_CLASS=HOST_C_GUEST_RUNTIME_ONLY' ||
     lines.at(-1)!=='OFFICIAL_ATTO_COMPILER=NOT_EXECUTED')
    deny('wrong evidence class');
  const snapshots=[];
  for(let run=1;run<=2;run++){
    const fp=[];
    for(let i=0;i<STEPS.length;i++){
      const line=lines[(run-1)*STEPS.length+i];
      const m=RE.exec(line);
      if(!m || Number(m[1])!==run) deny('noncanonical event or wrong run');
      const [name,result,state,revision,pending,view,phase]=STEPS[i];
      if(m[2]!==name || m[3]!==result || Number(m[4])!==state ||
         Number(m[5])!==revision || Number(m[6])!==pending ||
         m[7]!==view) deny('lifecycle transition mismatch at '+name);
      fp.push(m[8]);
      if(fp[i]!==fp[0] && phase===0) deny('uncommitted event modified trace');
      if(phase===1 && fp[i]===fp[0]) deny('committed event did not change trace');
      if(i>=4 && fp[i]!==fp[3]) deny('closed/denied event modified trace');
    }
    snapshots.push(fp);
  }
  if(snapshots[0].join('|')!==snapshots[1].join('|'))
    deny('nondeterministic native trace across fresh scenes');
  return Object.freeze({
    classification:'HOST_NATIVE_C_UI_LIFECYCLE_REVIEW_REQUIRED',
    runs:2,events:STEPS.length*2,staleOrDeniedPresses:4,
    sourceGuest:'C_TEST_DOUBLE_ONLY',attoCompiler:'NOT_EXECUTED',
    finalTraceFingerprint:snapshots[0][3]
  });
}
