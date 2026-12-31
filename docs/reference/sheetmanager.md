# SheetManager

SheetManager is used to control all action sheets globally. It requires an `id` prop set on the action sheet you want to control.

## `show`

Shows the action sheet with the given id with the provided options.

Parameters:

`id`

An id of the action sheet you want to show.

| Type   | Required |
| ------ | -------- |
| string | true     |

`options`

| Type                                    | Required |
| --------------------------------------- | -------- |
| [`ShowOptions`](/reference/showoptions) | false    |

```ts
SheetManager.show('example-sheet');
```

This method is async. It resolves when the action sheet closes. It can return a result from the action sheet if needed.

```ts
const confirmed = await SheetManager.show('confirm-sheet');
```

You can also send some data to the action sheet. This data will be availble in the action sheet component.

```ts
const confirmed = await SheetManager.show('confirm-sheet', {
  payload: {message: 'Do you want to open this link?'},
});
```

Pass `queue: true` to present sheets one at a time in FIFO order (across the same or different sheet IDs). Each call keeps its own `payload`, `onClose`, and returned `Promise`.

```ts
const first = SheetManager.show('confirm-sheet', {
  queue: true,
  payload: {message: 'First prompt'},
});
const second = SheetManager.show('other-sheet', {
  queue: true,
  payload: {step: 2},
});
```

The queue selects the provider when each request reaches the front. If no mounted sheet or provider accepts the request in that context, or if `hideAll` cancels a waiting request, `onClose` receives `undefined` and the promise resolves to `undefined`.

Use `queue: true` consistently for calls that share an ID and context. An immediate call can still update the same sheet and receive the same close event. To open a nested sheet that must close before its parent, leave it out of the queue.

## `hide`

Hide the action sheet with the given id.

Parameters:

`id`

An id of the action sheet you want to hide.

| Type   | Required |
| ------ | -------- |
| string | true     |

`options`

| Type                                    | Required |
| --------------------------------------- | -------- |
| [`HideOptions`](/reference/hideoptions) | false    |

```ts
SheetManager.hide('example-sheet');
```

The hide function takes an optional `data` parameter which can be used to return some data to the caller, i.e the function that called `SheetManager.show` initially.

```ts
SheetManager.hide('example-sheet', {
  payload: {confirmed: true},
});
```

`hide` only closes the currently presented sheet and does not cancel subsequent queued requests with the same `id`.

## `update`

Update an active ActionSheet with new payload or override it's props.

Parameters:

`id`

An id of the action sheet.

| Type   | Required |
| ------ | -------- |
| string | true     |

`options`

| Type                                        | Required |
| ------------------------------------------- | -------- |
| [`UpdateOptions`](/reference/updateoptions) | true     |

```ts
SheetManager.update('payload', {
  payload: {
    candy: 'Chocolate',
  },
});
```

## `hideAll`

Hide all the action sheets that are currently opened and cancel any matching waiting requests in the presentation queue. Cancelled queued requests invoke `onClose(undefined)` and resolve their returned promises with `undefined`.

Parameters:

`id`

Optional sheet id. When provided, only hides open sheets and cancels waiting queued requests matching that id.

| Type   | Required |
| ------ | -------- |
| string | false    |

```ts
SheetManager.hideAll();
// or only hide/cancel a specific sheet id
SheetManager.hideAll('confirm-sheet');
```

## `get`

Gives you the internal `ref` for the action sheet which can then be used to invoke methods in [`ActionSheetRef`](/reference/actionsheetref)

Parameters:

`id`

An id of the action sheet you want to hide.

| Type   | Required |
| ------ | -------- |
| string | true     |

`context`

If the action sheet you want to get exists in a specific `SheetProvider`, pass it's context along to get the correct `ref`. Normally this returns the top-most rendered sheet ref automatically.

| Type   | Required |
| ------ | -------- |
| string | false    |

```ts
SheetManager.get('example-sheet')?.current?.snapToOffset(25);
// or inside some modal with it's own `SheetProvider`
SheetManager.get('example-sheet', 'local-context')?.current?.snapToOffset(25);
```

## `getActiveSheets`

Get all active sheets for a given sheet id.

Parameters:

`id`

An id of the action sheet.

| Type   | Required |
| ------ | -------- |
| string | true     |

```ts
const activeSheets = SheetManager.getActiveSheets('example-sheet');
for (const sheet of activeSheets) {
  if (sheet.ref.current.currentPayload().id === 'custom-id') {
    sheet.ref.current.hide();
  }
}
```
