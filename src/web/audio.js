import {fetchAsset} from './resources.js';
// Event ids are shared with the native engine. Original sounds © Sublab Games.
import {SOUND_FILES} from '../runtime/sound.mjs';
export function createAudioPlayer() {
 let context,loading,timing={},muted=false;const buffers=new Map(),playing=new Map();
 function stop(id){for(const source of playing.get(id)||[])source.stop();playing.delete(id);}
 function stopAll(){for(const id of playing.keys())stop(id);}
 return {
  async unlock(){
   if(!context){context=new AudioContext();loading=Promise.all([fetchAsset('assets/audio-timing.json').then(r=>r.json()).then(data=>timing=data),...SOUND_FILES.map(async(file,id)=>{const response=await fetchAsset(`assets/audio/${file}`);if(!response.ok)throw Error(`Missing audio: ${file}`);buffers.set(id,await context.decodeAudioData(await response.arrayBuffer()));})]);}
   if(context.state==='suspended')await context.resume();await loading;
  },
  play(event){
   if(event<0){stop(-event-1);return;}
   if(muted||context?.state!=='running')return;const spin=event>=1000?event-1000:null;event=spin===null?event:25;const buffer=buffers.get(event);if(!buffer)return;
   const source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
   if(!playing.has(event))playing.set(event,new Set());const sources=playing.get(event);sources.add(source);source.onended=()=>{sources.delete(source);if(!sources.size&&playing.get(event)===sources)playing.delete(event);};
   const offset=spin!==null?2.1-2.1*Math.pow(spin/10,.3):event===8?1:0,clip=timing[event];
   source.loop=event===24;
   if(clip){
    const seek=clip.seekSamples/clip.sampleRate,duration=clip.sampleCount/clip.sampleRate;
    source.loopStart=seek;source.loopEnd=seek+duration;
    if(source.loop)source.start(0,seek+offset);else source.start(0,seek+offset,Math.max(0,duration-offset));
   }else source.start(0,offset);
  },
  mute(value){muted=value;if(value)stopAll();},stopAll
 };
}
