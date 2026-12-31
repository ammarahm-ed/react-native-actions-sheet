# ShowOptions

## `payload`

Any data that you want the action sheet to recieve before it opens. This data will be available in `props` of action sheet component or in `onBeforeShow` prop on the `ActionSHeet before the action sheet is presented to the user.

| Type  | Required |
| ----- | -------- |
| `any` | false    |

## `context`

Provide the context of the `SheetProvider` where you want to present the action sheet.

| Type     | Required |
| -------- | -------- |
| `string` | false    |

## `overrideProps`

Override a ActionSheet's props that were defined when the component was declared.

```tsx
function ExampleSheet(props: SheetProps<'example-sheet'>) {
  return (
    <ActionSheet
      disableElevation={true}
      gestureEnabled
      {...props.overrideProps}
    />
  );
}
```

| Type                                         | Required |
| -------------------------------------------- | -------- |
| [`ActionSheetProps`](/reference/actionsheet) | false    |

## `onClose`

A callback function that is called when the action sheet closes.

Parameters:

`data`

Any data that is sent from the `hide` function of `SheetManager` can be recieved here.

| Type       | Required |
| ---------- | -------- |
| `function` | false    |

`snapIndex`

Set the snap point for the action sheet on open

| Type     | Required |
| -------- | -------- |
| `number` | false    |

## `queue`

When set to `true`, adds the sheet presentation request to a global FIFO queue so explicitly queued sheets are presented one at a time in call order (including across different sheet IDs). Each queued request keeps its own `payload`, `onClose`, `overrideProps`, `snapIndex`, `context`, and returned `Promise`.

When omitted or `false`, the sheet opens immediately with default behavior.

| Type      | Required | Default |
| --------- | -------- | ------- |
| `boolean` | false    | `false` |
