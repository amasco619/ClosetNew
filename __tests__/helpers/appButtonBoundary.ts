/**
 * Screen tests exercise real screen handlers while the shared button's timing
 * and native animation boundaries are covered separately in appButton.test.ts.
 */
export const appButtonBoundary = `
  import React from 'react'
  export const AppButton = ({
    label, loadingLabel, successLabel, leadingAccessory, trailingAccessory, subLabel,
    onPress, onDone, onError, busy, actionRef, ...props
  }) => {
    const handlePress = async () => {
      if (props.disabled || busy) return
      try {
        const result = await onPress()
        if (result !== false && successLabel) onDone?.()
      } catch (error) {
        onError?.(error)
      }
    }
    React.useImperativeHandle(actionRef, () => ({ press: handlePress }))
    return React.createElement(props.testID === 'sign-in-submit' ? 'TouchableOpacity' : 'Pressable',
      { accessibilityRole: 'button', ...props, onPress: handlePress, accessibilityState: { disabled: props.disabled, busy: !!busy } },
      leadingAccessory,
      React.createElement('Text', {}, busy ? loadingLabel || label : label),
      subLabel ? React.createElement('Text', {}, subLabel) : null,
      trailingAccessory)
  }
`;
