import './src/polyfills';
// Die Hintergrundabfrage muss beim Start bekannt sein, auch wenn iOS die App nur dafür weckt.
import './src/background';
import { registerRootComponent } from 'expo';
import { App } from './src/App';

registerRootComponent(App);
