"use client";

import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { usePathname, useRouter } from "next/navigation";
import RouterGuard from "@/components/auth/RouterGuard";
import AppHeader from "@/components/sidebar/app-header";
import AppFooter from "@/components/sidebar/app-footer";
import { AppSidebar } from "@/components/sidebar/app-sidebar";
import {
  BookOpen,
  GraduationCap,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  CircleUserIcon,
  MessageCircle,
  MessageSquareWarning,
  Newspaper,
  Users,
} from "lucide-react";

import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { clearUser } from "@/redux/features/auth/authSlice";
import ChangePasswordModal from "@/components/modals/ChangePasswordModal";
import ChangeEmailModal from "@/components/modals/ChangeEmailModal";

export default function StudentLayout({ children }) {
  const { user } = useSelector((state) => state.auth);

  // Role-based portal branding
  const data = {
    logo: {
      title: "Student Portal",
      description: "KiU Management System",
      url: "/student/dashboard",
    },
  };

  const router = useRouter();
  const pathname = usePathname();
  const isMessagesPage = pathname === "/student/messages";
  const dispatch = useDispatch();

  const [modal, setModal] = useState(null);

  const handleProfileAction = (action) => {
    if (action === "change-password") setModal("password");
    if (action === "change-email") setModal("email");
  };

  const handleLogout = () => {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    dispatch(clearUser());
    router.replace("/login");
  };

  const sidebar_section = [];

  // ── My Dashboard ──
  sidebar_section.push({
    section_title: "My Dashboard",
    section_items: [
      { title: "Dashboard", url: "/student/dashboard", icon: <LayoutDashboard /> },
      { title: "News Feed", url: "/student/newsfeed", icon: <Newspaper /> },
      { title: "Messages", url: "/student/messages", icon: <MessageCircle /> },
      { title: "Complain Box", url: "/student/complain-box", icon: <MessageSquareWarning /> },
    ],
  });

  // ── My Courses (per year / semester) ──
  sidebar_section.push({
    section_title: "My Courses",
    section_items: [
      {
        title: "First Year",
        icon: <GraduationCap />,
        isActive: false,
        items: [
          { title: "First Semester", url: "/student/my-courses/1-1", icon: <BookOpen /> },
          { title: "Second Semester", url: "/student/my-courses/1-2", icon: <BookOpen /> },
        ],
      },
      {
        title: "Second Year",
        icon: <GraduationCap />,
        isActive: false,
        items: [
          { title: "First Semester", url: "/student/my-courses/2-1", icon: <BookOpen /> },
          { title: "Second Semester", url: "/student/my-courses/2-2", icon: <BookOpen /> },
        ],
      },
      {
        title: "Third Year",
        icon: <GraduationCap />,
        isActive: false,
        items: [
          { title: "First Semester", url: "/student/my-courses/3-1", icon: <BookOpen /> },
          { title: "Second Semester", url: "/student/my-courses/3-2", icon: <BookOpen /> },
        ],
      },
      {
        title: "Fourth Year",
        icon: <GraduationCap />,
        isActive: false,
        items: [
          { title: "First Semester", url: "/student/my-courses/4-1", icon: <BookOpen /> },
          { title: "Second Semester", url: "/student/my-courses/4-2", icon: <BookOpen /> },
        ],
      },
    ],
  });

  // ── Everyone (continues) ──

  sidebar_section.push({
    section_title: "Teachers & Students",
    section_items: [
      { title: "All Teachers", url: "/student/teachers", icon: <Users /> },
      { title: "All Students", url: "/student/students", icon: <GraduationCap /> },
    ],
  });


  // ── My Profile ──
  sidebar_section.push({
    section_title: "My Profile",
    section_items: [
      { title: "View Profile", url: "/student/profile", icon: <CircleUserIcon /> },
      { title: "Change Password", action: "change-password", icon: <LockKeyhole /> },
      { title: "Change Email", action: "change-email", icon: <Mail /> },
    ],
  });

  return (
    <RouterGuard roles={["student"]}>
      <TooltipProvider>
        <SidebarProvider
          data-portal-messages-layout={isMessagesPage ? "" : undefined}
        >
          <AppSidebar
            logo={data.logo}
            sidebar_section={sidebar_section}
            user={user}
            onAction={handleProfileAction}
          />

          <SidebarInset>
            <AppHeader />
            <main
              data-portal-content
              className={`min-w-0 flex-1 ${isMessagesPage ? "flex min-h-0 flex-col" : ""}`}
            >
              <div
                data-portal-page
                data-portal-chat-page={isMessagesPage ? "" : undefined}
                className={`mx-auto w-full min-w-0 max-w-8xl ${
                  isMessagesPage
                    ? "flex min-h-0 flex-1 flex-col px-3 pt-4 pb-4 sm:px-5 sm:pt-6 sm:pb-6 lg:px-6"
                    : "px-3 py-4 sm:px-5 sm:py-6 lg:px-6"
                }`}
              >
                {children}
              </div>
            </main>
            {!isMessagesPage && <AppFooter />}
          </SidebarInset>
        </SidebarProvider>
      </TooltipProvider>

      <ChangePasswordModal
        isOpen={modal === "password"}
        onClose={() => setModal(null)}
        onSuccess={handleLogout}
      />
      <ChangeEmailModal
        isOpen={modal === "email"}
        onClose={() => setModal(null)}
        onSuccess={handleLogout}
      />
    </RouterGuard>
  );
}