/* eslint-disable curly */
import {RefObject} from 'react';
import {actionSheetEventManager} from './eventmanager';
import {providerRegistryStack, sheetsRegistry} from './provider';
import {ActionSheetProps, ActionSheetRef, Sheets} from './types';
let baseZindex = 999;
// Array of all the ids of ActionSheets currently rendered in the app.
const renderedSheetIds: string[] = [];
const refs: {[name: string]: RefObject<ActionSheetRef>} = {};

/**
 * Get rendered action sheets stack
 * @returns
 */
export function getSheetStack() {
  return renderedSheetIds.map(id => {
    const [sheetId, context] = id.split(':');
    return {
      id: sheetId,
      context: context || 'global',
    };
  });
}

/**
 * A function that checks whether the action sheet with the given id is rendered on top or not.
 * @param id
 * @param context
 * @returns
 */
export function isRenderedOnTop(id: string, context?: string) {
  return context
    ? renderedSheetIds[renderedSheetIds.length - 1] === `${id}:${context}`
    : renderedSheetIds[renderedSheetIds.length - 1].startsWith(id);
}

/**
 * Set the base zIndex upon which action sheets will be stacked. Should be called once in the global space.
 *
 * Default `baseZIndex` is `999`.
 *
 * @param zIndex
 */
export function setBaseZIndexForActionSheets(zIndex: number) {
  baseZindex = zIndex;
}

/**
 * Since non modal based sheets are stacked one above the other, they need to have
 * different zIndex for gestures to work correctly.
 * @param id
 * @param context
 * @returns
 */
export function getZIndexFromStack(id: string, context: string) {
  const index = renderedSheetIds.indexOf(`${id}:${context}`);
  if (index > -1) {
    return baseZindex + index + 1;
  }
  return baseZindex;
}

export type SheetShowOptions<SheetId extends keyof Sheets = never> = {
  /** Data passed to the sheet when it opens. */
  payload?: Sheets[SheetId]['payload'];

  /** Receives the sheet's result, or undefined if cancelled. */
  onClose?: (data: Sheets[SheetId]['returnValue'] | undefined) => void;

  /** The SheetProvider in which to present this sheet. */
  context?: string;

  /** Forward these props to the ActionSheet component to override its defaults. */
  overrideProps?: ActionSheetProps<SheetId>;

  snapIndex?: number;

  /**
   * When `true`, enqueue this sheet in a global FIFO queue so explicitly queued
   * sheets are presented one at a time in call order.
   *
   * @default false
   */
  queue?: boolean;
};

type QueuedSheetRequest = {
  id: string;
  present: () => Promise<void>;
  cancel: () => void;
};

function isRegisteredSheet(id: string) {
  return Object.prototype.hasOwnProperty.call(sheetsRegistry, id);
}

let queue: QueuedSheetRequest[] = [];
let queueRunning = false;

async function runQueue() {
  if (queueRunning) return;
  queueRunning = true;
  // Leave the current synchronous event dispatch before subscribing. A show
  // requested inside onClose must not receive the previous close notification.
  await Promise.resolve();
  while (queue.length) {
    const next = queue.shift()!;
    await next.present();
  }
  queueRunning = false;
}

class _SheetManager {
  context(options?: {context?: string; id?: string}) {
    if (!options) options = {};
    if (!options?.context) {
      // If no context is provided, use to current top most context
      // to render the sheet.
      for (const context of providerRegistryStack.slice().reverse()) {
        // We only automatically select nested sheet providers.
        if (context.startsWith('$$-auto') || context === 'global') {
          options.context = context;
          break;
        }
      }
    }
    return options.context;
  }

  /**
   * Show the ActionSheet with an id.
   *
   * @param id id of the ActionSheet to show
   * @param options
   */
  show<SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    options?: SheetShowOptions<SheetId> & {queue?: false},
  ): Promise<Sheets[SheetId]['returnValue']>;
  show<SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    options?: SheetShowOptions<SheetId>,
  ): Promise<Sheets[SheetId]['returnValue'] | undefined>;
  show<SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    options?: SheetShowOptions<SheetId>,
  ): Promise<Sheets[SheetId]['returnValue'] | undefined> {
    if (!options?.queue) {
      return SheetManager.presentSheet(id, options);
    }

    // Keep each request's typed payload and result together in its closure.
    const request = {...options};
    return new Promise((resolve, reject) => {
      queue.push({
        id,
        present: () =>
          SheetManager.presentSheet(id, request).then(resolve, reject),
        cancel: () => {
          try {
            request.onClose?.(undefined);
            resolve(undefined);
          } catch (error) {
            reject(error);
          }
        },
      });
      void runQueue();
    });
  }

  private presentSheet<SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    options?: SheetShowOptions<SheetId>,
  ): Promise<Sheets[SheetId]['returnValue'] | undefined> {
    return new Promise((resolve, reject) => {
      // Resolve the provider when the request reaches the front of the queue.
      const targetContext =
        this.context({context: options?.context}) || 'global';
      const registered = isRegisteredSheet(id);

      // Finish any close still in flight BEFORE subscribing to onclose_.
      // Otherwise a pending iOS dismissal can settle this new request.
      actionSheetEventManager.publish(
        `flush_close_${id}`,
        undefined,
        targetContext,
      );

      const handler = (
        data: Sheets[SheetId]['returnValue'] | undefined,
        context = 'global',
      ) => {
        if (targetContext !== context) return;
        sub.unsubscribe();
        try {
          options?.onClose?.(data);
          resolve(data);
        } catch (error) {
          reject(error);
        }
      };
      const sub = actionSheetEventManager.subscribe(`onclose_${id}`, handler);

      // Registration alone does not mean a provider is mounted in this context.
      // The matching receiver acknowledges the synchronous show event.
      let accepted = false;
      const accept = options?.queue
        ? () => {
            accepted = true;
          }
        : undefined;
      try {
        if (registered) {
          actionSheetEventManager.publish(
            `show_wrap_${id}`,
            options?.payload,
            targetContext,
            options?.overrideProps,
            options?.snapIndex,
            accept,
          );
        } else {
          actionSheetEventManager.publish(
            `show_${id}`,
            options?.payload,
            targetContext,
            options?.snapIndex,
            accept,
          );
        }
      } catch (error) {
        sub.unsubscribe();
        throw error;
      }

      if (options?.queue && !accepted) {
        if (__DEV__) {
          console.warn(
            `SheetManager.show: No sheet accepted "${id}" in "${targetContext}". Skipping queued presentation.`,
          );
        }
        handler(undefined, targetContext);
      }
    });
  }

  /**
   * Update an active ActionSheet with new payload or override it's props.
   */
  async update<SheetId extends keyof Sheets>(
    id: SheetId,
    options: {
      /**
       * Provide `context` of the `SheetProvider` where the action sheet is rendered.
       */
      context?: string;
      /**
       * Any data to pass to the ActionSheet. Will be available from the component `props` or in `onBeforeShow` prop on the action sheet.
       */
      payload: Sheets[SheetId]['payload'];

      /**
       * Override a ActionSheet's props that were defined when the component was declared.
       * 
       * You need to forward these props to the ActionSheet component manually.
       * ```tsx
       * function ExampleSheet(props: SheetProps<'example-sheet'>) {
  return (
    <ActionSheet
      disableElevation={true}
      gestureEnabled
      {...props.overrideProps}
    />
  );
}
       * ```
       */
      overrideProps?: ActionSheetProps<SheetId>;

      /**
       * If there are multiple sheets active with the same id, you can provide this function to select
       * which sheet to update based on current payload or other sheet data.
       */
      shouldUpdate?: (sheet: {
        id: SheetId;
        context: string;
        ref: RefObject<ActionSheetRef<SheetId>>;
      }) => Promise<boolean>;
    },
  ) {
    if (!options || !id) return;

    const renderedSheets = this.getActiveSheets(id);
    if (!renderedSheets.length) {
      if (__DEV__) {
        console.warn('Found no sheets to update with id: ', id);
      }
      return;
    }

    if (options.shouldUpdate) {
      for (const sheet of renderedSheets) {
        const shouldUpdate = await options.shouldUpdate?.(sheet);
        if (shouldUpdate) {
          actionSheetEventManager.publish(
            `update_${sheet.id}`,
            options?.payload,
            sheet.context || 'global',
            options?.overrideProps,
          );
        }
      }
    } else {
      actionSheetEventManager.publish(
        `update_${id}`,
        options?.payload,
        renderedSheets.pop().context || 'global',
        options?.overrideProps,
      );
    }
  }

  /**
   * An async hide function. This is useful when you want to show one ActionSheet after closing another.
   *
   * @param id id of the ActionSheet to hide
   * @param data
   */
  async hide<SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    options?: {
      /**
       * Return some data to the caller on closing the Sheet.
       */
      payload?: Sheets[SheetId]['returnValue'];
      /**
       * Provide `context` of the `SheetProvider` to hide the action sheet.
       */
      context?: string;
    },
  ): Promise<Sheets[SheetId]['returnValue']> {
    return new Promise(resolve => {
      let currentContext = options?.context;
      if (!currentContext) {
        for (const context of providerRegistryStack.slice().reverse()) {
          if (context.startsWith('$$-auto') || context === 'global') {
            if (renderedSheetIds.indexOf(`${id}:${context}`) === -1) continue;
            currentContext = context;
            break;
          }
        }
      }

      const hideHandler = (data: any, context = 'global') => {
        if (
          context !== 'global' &&
          currentContext &&
          currentContext !== context
        )
          return;
        sub?.unsubscribe();
        resolve(data);
      };
      var sub = actionSheetEventManager.subscribe(`onclose_${id}`, hideHandler);
      actionSheetEventManager.publish(
        isRegisteredSheet(id) ? `hide_wrap_${id}` : `hide_${id}`,
        options?.payload,
        currentContext,
      );
    });
  }

  /**
   * Hide all the opened ActionSheets and cancel any matching waiting queued sheets.
   *
   * @param id Hide all sheets and cancel waiting queued sheets for the specific id.
   */
  hideAll<SheetId extends keyof Sheets>(id?: SheetId | (string & {})) {
    const cancelled = queue.filter(item => !id || item.id === id);
    queue = id ? queue.filter(item => item.id !== id) : [];
    cancelled.forEach(item => item.cancel());

    renderedSheetIds.slice().forEach(_id => {
      const sheetId = _id.split(':')[0];
      if (id && sheetId !== id) return;
      actionSheetEventManager.publish(`hide_${sheetId}`);
    });
  }

  registerRef = (
    id: string,
    context: string,
    instance: RefObject<ActionSheetRef>,
  ) => {
    refs[`${id}:${context}`] = instance;
  };

  /**
   *
   * Get internal ref of a sheet by the given id.
   *
   * @param id Id of the sheet
   * @param context Context in which the sheet is rendered. Normally this function returns the top most rendered sheet ref automatically.
   */
  get = <SheetId extends keyof Sheets>(
    id: SheetId | (string & {}),
    context?: string,
  ): RefObject<ActionSheetRef<SheetId>> => {
    if (!context) {
      for (let _id of renderedSheetIds.slice().reverse()) {
        if (_id.includes(`${id}:`)) {
          context = _id.split(':')[1];
        }
      }
    }
    return refs[`${id}:${context}`] as RefObject<ActionSheetRef<SheetId>>;
  };

  add = (id: string, context: string) => {
    // Key on `id:context`, the same shape stored below. Checking the bare `id`
    // never matched an entry, so re-registering the same sheet piled up
    // duplicates.
    const key = `${id}:${context || 'global'}`;
    if (renderedSheetIds.indexOf(key) < 0) {
      renderedSheetIds[renderedSheetIds.length] = key;
    }
  };

  remove = (id: string, context: string) => {
    // Same key for the lookup and the splice (the old code checked
    // `${id}:${context}` but spliced `${id}:${context || 'global'}`), and a
    // delete count of 1 -- `splice(index)` removed every entry after this one,
    // so removing A also unregistered any sheet registered after it.
    const key = `${id}:${context || 'global'}`;
    const index = renderedSheetIds.indexOf(key);
    if (index > -1) {
      renderedSheetIds.splice(index, 1);
    }
  };
  /**
   * Get all rendered sheets for a Sheet Id.
   */
  getActiveSheets<SheetId extends keyof Sheets>(id: SheetId) {
    return renderedSheetIds
      .filter(renderdId => renderdId.startsWith(id))
      .map(renderdId => {
        const [id, context] = renderdId.split(':');
        return {
          id: id as SheetId,
          context,
          ref: this.get<SheetId>(id, context),
        };
      });
  }
}

/**
 * SheetManager is used to imperitively show/hide any ActionSheet with a
 * unique id prop.
 */
export const SheetManager = new _SheetManager();
