import { chromeParams, Header, headerLogoImage, loadKitFonts, SANS, SERIF } from './kit';
import { publicImage } from './public-files';
import { FILL, Img } from './shared';
import type { ThemeDefinition } from './types';

export const golfTheme: ThemeDefinition = {
  loadFonts: loadKitFonts,
  fontFamily: SANS,
  async render(_props, context) {
    const { host } = chromeParams(context);
    const [logo, course] = await Promise.all([headerLogoImage(), publicImage('chronicle/golf.jpg')]);

    return (
      <div style={{ ...FILL, background: '#120a09', color: '#fff5df', fontFamily: SANS }}>
        <Img src={course} width={1200} height={630} />
        <div style={{ ...FILL, flexDirection: 'column', alignItems: 'flex-start', padding: '52px 64px' }}>
          <Header logoSrc={logo} />
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto', fontFamily: SERIF, fontSize: 91, lineHeight: 1.08, fontWeight: 700, letterSpacing: -4 }}>
            <span>Azeroth</span>
            <span>Golf Club</span>
          </div>
          <div style={{ display: 'flex', marginTop: 'auto', fontSize: 25, color: '#e0cab4' }}>
            {host}/golf
          </div>
        </div>
      </div>
    );
  },
};
