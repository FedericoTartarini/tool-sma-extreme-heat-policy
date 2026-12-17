import { Box, Center, Container, Loader, Stack } from "@mantine/core";
import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import { RouteScrollToTop } from "@/app/layout/RouteScrollToTop";
import { SiteFooter } from "@/app/layout/SiteFooter";
import { SiteHeader } from "@/app/layout/SiteHeader";
import { CONTENT_PADDING } from "@/config/uiLayout";

/**
 * Provides the shared page shell with header, content container, and footer.
 */
export function SiteShell() {
  return (
    <Stack gap={0} mih="100dvh" bg="gray.1">
      <RouteScrollToTop />
      <SiteHeader />
      <Box component="main" flex={1}>
        <Container size="sm" pt={0} pb={CONTENT_PADDING} px={CONTENT_PADDING}>
          {/* Pages load lazily (see App.tsx), so the header and footer stay
              on screen while a page's code downloads. */}
          <Suspense
            fallback={
              <Center py="xl">
                <Loader color="orange" />
              </Center>
            }
          >
            <Outlet />
          </Suspense>
        </Container>
      </Box>
      <SiteFooter />
    </Stack>
  );
}
