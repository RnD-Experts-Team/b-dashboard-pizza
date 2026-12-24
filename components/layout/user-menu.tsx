"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { User, Settings, LogOut, LayoutGrid, Loader2, Type, Palette } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogoutDebriefDialog } from "@/components/perfect-day/debrief/logout-debrief-dialog";
import { useLogoutDebrief } from "@/lib/hooks/use-logout-debrief";
import { useAuthStore } from "@/lib/auth/auth.store";
import { LayoutSwitcher } from "./layout-switcher";
import { FontSwitcher } from "./font-switcher";
import { ThemeEditor } from "./theme-editor";

interface UserMenuProps {
  collapsed?: boolean;
}

export function UserMenu({ collapsed = false }: UserMenuProps) {
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const t = useTranslations("common");
  const { user, logout } = useAuthStore();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [fontOpen, setFontOpen] = useState(false);
  const [themeEditorOpen, setThemeEditorOpen] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [debriefStores, setDebriefStores] = useState<string[]>([]);
  const { check, checking } = useLogoutDebrief();

  const leave = () => {
    logout();
    router.push(`/${locale}/auth/login`);
  };

  // A store manager writes their own debrief first.
  const handleLogout = async () => {
    const owed = await check();
    if (owed.length === 0) return leave();
    setMenuOpen(false);
    setDebriefStores(owed);
  };

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "U";

  return (
    <>
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={cn(
            "w-full justify-start gap-3",
            collapsed && "justify-center px-2"
          )}
        >
          <Avatar className="h-8 w-8">
            <AvatarImage src={user?.avatar || undefined} alt={user?.name} />
            <AvatarFallback className="bg-primary text-primary-foreground text-xs">
              {initials}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="flex flex-col items-start text-start">
              <span className="text-sm font-medium truncate max-w-35">
                {user?.name || t("user")}
              </span>
              <span className="text-xs text-muted-foreground truncate max-w-35">
                {user?.email || t("guestEmail")}
              </span>
            </div>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium">{user?.name || t("user")}</p>
            <p className="text-xs text-muted-foreground">
              {user?.email || t("guestEmail")}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/${locale}/dashboard/settings/profile`} className="cursor-pointer">
            <User className="me-2 h-4 w-4" />
            {t("profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/${locale}/dashboard/settings`} className="cursor-pointer">
            <Settings className="me-2 h-4 w-4" />
            {t("settings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setLayoutOpen(true);
          }}
          className="cursor-pointer"
        >
          <LayoutGrid className="me-2 h-4 w-4" />
          Layout
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setFontOpen(true);
          }}
          className="cursor-pointer"
        >
          <Type className="me-2 h-4 w-4" />
          Change Font
        </DropdownMenuItem>
        {/* <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setThemeEditorOpen(true);
          }}
          className="cursor-pointer"
        >
          <Palette className="me-2 h-4 w-4" />
          Theme Editor
        </DropdownMenuItem> */}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            // The menu stays open, spinning, while the debrief is checked.
            e.preventDefault();
            void handleLogout();
          }}
          disabled={checking}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          {checking ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <LogOut className="me-2 h-4 w-4" />}
          {t("logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    {debriefStores.length > 0 && <LogoutDebriefDialog stores={debriefStores} onClose={() => setDebriefStores([])} onLogout={leave} />}
    <LayoutSwitcher open={layoutOpen} onOpenChange={setLayoutOpen} />
    <FontSwitcher open={fontOpen} onOpenChange={setFontOpen} />
    {/* <ThemeEditor open={themeEditorOpen} onOpenChange={setThemeEditorOpen} /> */}
    </>
  );
}
