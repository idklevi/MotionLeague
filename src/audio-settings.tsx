import {useSyncExternalStore} from 'react';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from './audio-preferences';

export function AudioSettings() {
  const prefs = useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences);
  return <fieldset className="audio-settings">
    <legend>Game audio</legend>
    <label><input type="checkbox" checked={prefs.enabled}
      onChange={event=>updateAudioPreferences({enabled:event.currentTarget.checked})}/> Enable game audio</label>
    <label><input type="checkbox" checked={prefs.muted}
      onChange={event=>updateAudioPreferences({muted:event.currentTarget.checked})}/> Mute all audio</label>
    <label>Music volume <input type="range" min="0" max="100" value={Math.round(prefs.music*100)}
      onChange={event=>updateAudioPreferences({music:Number(event.currentTarget.value)/100})}/></label>
    <label>Sound-effects volume <input type="range" min="0" max="100" value={Math.round(prefs.effects*100)}
      onChange={event=>updateAudioPreferences({effects:Number(event.currentTarget.value)/100})}/></label>
    <p>Audio starts after you interact with a game.</p>
  </fieldset>;
}
