import { bootstrapApplication } from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
  PreloadAllModules,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import {
  appModalEnterAnimation,
  appModalLeaveAnimation,
} from './app/animations/modal-sheet.animation';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

// App Bootstrap
bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({
      modalEnter: appModalEnterAnimation,
      modalLeave: appModalLeaveAnimation,
    }),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
  ],
});
