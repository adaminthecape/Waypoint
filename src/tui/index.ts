import React from 'react';
import { render } from 'ink';
import { createNodeApp } from '../node/composition.js';
import { App } from './App.js';

const { service, speech } = createNodeApp();
const ui = render(React.createElement(App, { service, speech }));

await ui.waitUntilExit();
