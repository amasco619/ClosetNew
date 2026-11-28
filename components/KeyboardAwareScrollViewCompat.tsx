// template
import { forwardRef, type Ref } from "react";
import { Platform, ScrollView, ScrollViewProps } from "react-native";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";

type Props = KeyboardAwareScrollViewProps & ScrollViewProps;

export const KeyboardAwareScrollViewCompat = forwardRef<KeyboardAwareScrollViewRef, Props>(
  function KeyboardAwareScrollViewCompat({
    children,
    keyboardShouldPersistTaps = "handled",
    ...props
  }, ref) {
    if (Platform.OS === "web") {
      return (
        <ScrollView
          ref={ref as Ref<ScrollView>}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          {...props}
        >
          {children}
        </ScrollView>
      );
    }
    return (
      <KeyboardAwareScrollView
        ref={ref}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        {...props}
      >
        {children}
      </KeyboardAwareScrollView>
    );
  },
);
