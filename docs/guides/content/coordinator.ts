// The coordinator guide: shorter than the volunteer one, for coordinators
// (Global, Harvest and Supervisor) and warehouse supervisors. Pictures are
// from a computer; the phone app's admin is described in words. Check each
// page against the screens when they change, then recapture and rebuild
// (docs/guides/README.md).
import { WEBSITE } from "./settings";
import type { Guide } from "./types";

export const coordinatorGuide: Guide = {
  slug: "satisfy-coordinator-guide",
  title: "Running volunteering at Satisfy",
  subtitle: "A short guide to the coordinator admin",
  short: "Coordinator guide",
  audience: "For coordinators and warehouse supervisors",
  size: "desktop",
  photo: "warehouse",

  welcome: {
    title: "How to use this guide",
    body: [
      "This guide is for coordinators, including a new coordinator, and for warehouse supervisors. It covers the everyday jobs: filling gaps in the roster, new volunteers, training, harvests and messages.",
      `The admin is on the website at **${WEBSITE}/admin**. It works best on a computer, so the pictures here are from one. You sign in the same way volunteers do, with your email and password, or with Google or Apple.`,
      "Most day-to-day jobs can also be done in the **Satisfy Volunteers** phone app. The last section says what is there.",
      "The orange numbers in each picture match the numbered steps under it. The names and dates are made up.",
      "Volunteers have their own guide, **Volunteering with Satisfy**, which shows the app from their side. It is worth a read so you know what they see.",
    ],
  },

  sections: [
    {
      title: "Every day",
      summary: "The Today page, gaps in the roster and finding cover.",
      pages: [
        {
          title: "Start on **Today**",
          intro: "Today is the first page you see. It shows what needs you this week and next.",
          shot: "c-today",
          steps: [
            "The menu on the left takes you to every part of the admin. An orange number means something is waiting, such as new applications.",
            "This box shows the shifts that still need cover. Days with a gap have an orange number; orange shifts are short of people.",
            "Click **Open the roster** to start filling them, or click a shift in the box to go straight to it.",
          ],
        },
        {
          title: "Gaps to fill",
          intro: "Further down Today are today's roster, the gaps over the next 14 days, and who is behind on training.",
          shot: "c-gaps",
          steps: [
            "Each gap says why it is open, such as a regular volunteer away sick, or no regular volunteer for that slot. Click it to find cover.",
          ],
          tip: "Below the gaps are new applications, harvests and upcoming training sessions, each with a link to the full page.",
        },
        {
          title: "Find cover for a shift",
          intro: "A shift that is short of people shows who was released from it, and who could take their place.",
          shot: "c-find-cover",
          steps: [
            "**Released from this shift** shows who is away and why.",
            "**Find cover** lists everyone who holds the role, has current training, is not away and is not on another shift that day. People happy to help at the last minute are at the top.",
            "Phone someone, and when they say yes, click **Add** next to their name. They are emailed, and sent a push notification if they use the app.",
          ],
          tip: "Volunteers can also see gaps on their **Cover** tab and take them themselves. Taking one fills the gap here straight away.",
        },
      ],
    },
    {
      title: "The roster",
      summary: "Weeks of shifts, new shifts and who is away.",
      pages: [
        {
          title: "The roster",
          shot: "c-roster",
          steps: [
            "Use the arrows to move between weeks, or **Today** to come back to this week.",
            "Switch between a **Week** and a **Month** view.",
            "**New shift** adds a one-off shift.",
            "**Bulk schedule** rolls out shifts over a range of dates. You see everything before it is made, and regular volunteers land on their usual day by themselves.",
          ],
          tip: "Click any shift to open it, add or remove people, or mark who came. A shift marked **Short** needs more people.",
        },
        {
          title: "Who is away",
          intro: "**Absences** shows everyone who is away over the next four weeks, and the shifts that leaves open.",
          shot: "c-absences",
          steps: [
            "Under each absence are the shifts it released. **Needs cover** means nobody has taken it yet: click it to find cover.",
          ],
          tip: "Volunteers mark themselves away in the app or on the website, and their shifts are released for them.",
        },
        {
          title: "Record an absence for someone",
          intro: "For a volunteer who phones in rather than using the app. It is at the bottom of the **Absences** page.",
          shot: "c-absence-record",
          steps: [
            "Pick the volunteer.",
            "Choose the first day they are away (**From**) and the last (**To**).",
            "Pick a reason, and add a note if it helps.",
            "Click **Record absence**. Their shifts on those days are released, and they get the same email as if they had done it themselves.",
          ],
        },
      ],
    },
    {
      title: "Volunteers",
      summary: "New applications, finding a volunteer and their records.",
      pages: [
        {
          title: "New applications",
          intro: "Everyone who signs up on the website or in the app comes to **Applications** first.",
          shot: "c-applications",
          steps: [
            "**Approve** creates their account and emails them a link to choose a password. They start in training.",
            "**Waiting list** is for when there is no place for them yet. They are told, and you can approve them later.",
            "**Decline** if they are not a fit. They are emailed to say so.",
          ],
          tip: "People who sign up for harvests only are approved straight away and go into the harvest pool, so they do not wait here. You are emailed when they do.",
        },
        {
          title: "Find a volunteer",
          shot: "c-volunteers",
          steps: [
            "Search by name, suburb or email, or narrow the list by role and training.",
            "Click a name to open their page.",
          ],
          tip: "**Add volunteer** is for someone who cannot sign up themselves. You can email them a link to choose a password.",
        },
        {
          title: "A volunteer's page",
          intro: "Everything about one volunteer: what they still need to do, their details and their history.",
          shot: "c-volunteer",
          steps: [
            "What they need to do next, here their initial visit. You can book it for them.",
            "Their induction: the Ministry of Justice check and the agreements they have signed.",
            "Their contact details and availability. Click **Edit details** to change them while you are on the phone.",
          ],
        },
        {
          title: "Training record and roles",
          intro: "Further down a volunteer's page.",
          shot: "c-volunteer-training",
          steps: [
            "**Mark complete** records training done another way, such as on paper. Use **Not applicable** for training they do not need.",
            "**Roles** decide which shifts a volunteer can book and which training they need. New volunteers start **In training**: give them a role once their training is done.",
          ],
          tip: "Further down again, **Log a call** and **Add a note** keep a record of your conversations, alongside the emails they have been sent.",
        },
      ],
    },
    {
      title: "Induction and training",
      summary: "Ministry of Justice checks, agreements, modules and sessions.",
      pages: [
        {
          title: "Induction",
          intro: "**Induction** shows who still has a Ministry of Justice check or an agreement to sort out.",
          shot: "c-induction",
          steps: [
            "**Needs something** lists everyone with something to do. The other tabs narrow it down, such as checks that are due for renewal.",
            "When a volunteer sends you their check, click **Record check** (or **Record new check** for a renewal) next to their name.",
          ],
          tip: "Volunteers request the check themselves online. The agreements they tick on their induction page are counted at the top.",
        },
        {
          title: "Record a Ministry of Justice check",
          shot: "c-record-check",
          steps: [
            "Pick the date printed on the check.",
            "Click **Record check**. It renews three years from that date, and the volunteer is emailed to say it is done.",
          ],
          tip: "They are reminded before it runs out, and so are you.",
        },
        {
          title: "Training",
          intro: "**Training** sets what each role must complete and how often, and shows who is behind.",
          shot: "c-training",
          steps: [
            "**Modules** are the online and in-person training. **People** shows who is overdue, **Sessions** the in-person sessions, and **Reminders** when volunteers are reminded.",
          ],
          tip: "Volunteers cannot book a shift until the training for its role is current, so keep an eye on **People**.",
        },
        {
          title: "Run an in-person session",
          intro: "Initial visits and in-person training are run as sessions that volunteers book in the app.",
          shot: "c-sessions",
          steps: [
            "**Schedule a session**: pick the module, the date and time, where it is, how many can come and who runs it.",
            "Open a session to see who is coming. On the day, mark who came; their training record is filled in for them.",
          ],
        },
      ],
    },
    {
      title: "Harvests",
      summary: "Planning a harvest, the harvest lead and the site induction.",
      pages: [
        {
          title: "Plan a harvest",
          intro: "Harvests are one-off picking days for the volunteers in the harvest pool.",
          shot: "c-harvests",
          steps: [
            "**Plan a harvest**. Save it as a draft while the details firm up.",
            "Drafts are marked **Draft**. Open one and publish it when it is ready: the whole harvest pool is emailed and notified, with a **Sign up** button.",
          ],
        },
        {
          title: "A harvest's page",
          shot: "c-harvest",
          steps: [
            "Pick a **Harvest lead**: anyone in the harvest pool, or a coordinator. They are told, see the crew with phone numbers, and mark who came from their phone on the day.",
            "The **Site induction** is what volunteers must read and tick before they can sign up. You can see how many have accepted it.",
            "**Message crew** sends a message to everyone signed up, for example if the time changes.",
          ],
          tip: "Fill in the **Site scope and induction form** on the site visit, here or in the app. **Add images** puts maps and photos under a question, and **Print or save as PDF** keeps them with the form.",
        },
      ],
    },
    {
      title: "Messages",
      summary: "Announcements, and checking what has been sent.",
      pages: [
        {
          title: "Send an announcement",
          intro: "For news or a change of plans. It goes by email, and as a push notification to phones with the app.",
          shot: "c-announcement",
          steps: [
            "Choose who it goes to: everyone, some roles (such as the harvest pool), the crew of one shift, or everyone on one shift type. The names it will reach are listed underneath.",
            "Write the subject and message. **Kia ora** and your sign-off are added for you, as the preview on the right shows.",
            "Click **Review and send**, check it, then send.",
          ],
        },
        {
          title: "Check what was sent",
          intro: "The **Outbox** lists every email and notification the system has sent, newest first.",
          shot: "c-outbox",
          body: [
            "Use it to check whether someone was told about a shift, a reminder or a change. Click a message to read it as they did.",
            "Anything that could not be delivered is tried again for two days. Push notifications go to volunteers using the app; anyone not signed in to it on a phone gets an email instead.",
          ],
          tip: "The wording of the automatic emails can be changed under **Emails and import**, and each one can be turned off for some roles.",
        },
      ],
    },
    {
      title: "Set-up",
      summary: "Resources, coordinators and the rest of the set-up.",
      pages: [
        {
          title: "Add a resource",
          intro: "Resources are the guides, videos and documents volunteers can open in the app. This is how to add this guide or the volunteer guide.",
          shot: "c-resources",
          steps: [
            "Under **Resources**, click **Add a resource** and pick a section, such as **Guides and videos**.",
            "Give it a title and summary, and paste the link: a Google Drive, YouTube or website link. In Google Drive, share the file as **Anyone with the link** and **Viewer** first.",
            "Pick the roles it is for, or leave them all off for everyone, then click **Add resource**. **Let volunteers know** sends them a notification.",
          ],
        },
        {
          title: "Coordinators",
          shot: "c-coordinators",
          steps: [
            "**Add coordinator** gives someone access to the admin. They are emailed a link to set up their account, which lasts seven days.",
            "Their type decides which emails and alerts they get: a **Global coordinator** gets them all, a **Harvest coordinator** those about harvests, and a **Supervisor coordinator** those about the warehouse and driver shifts.",
          ],
          tip: "Every coordinator can use all of the admin, so only add people you trust with volunteers' details. Turn on **Also volunteers** for a coordinator who still does shifts.",
        },
        {
          title: "The rest of the set-up",
          intro: "The pages under **Set-up** in the menu change rarely. Ask the Global coordinator before changing them.",
          body: [
            "**Shift types**: the regular shifts, their days, times, crew sizes and the usual driver or supervisor.",
            "**Routes**: the driver routes and their stops.",
            "**Agreements** and **Policies**: what volunteers sign and read on their induction.",
            "**Employees**: paid staff, who see the roster, keep their training current, and can be picked as a driver, supervisor or trainer.",
            "**Emails and import**: the automatic emails, their wording and when they are sent.",
            "**Reports**, near the top of the menu: hours, active volunteers, no-shows and training, with a spreadsheet to download.",
          ],
        },
      ],
    },
    {
      title: "Supervisors and the phone app",
      summary: "What warehouse supervisors see, and coordinating from a phone.",
      pages: [
        {
          title: "For warehouse supervisors: **Who's on**",
          intro: "Supervisors and other staff sign in to the same app and website. Instead of booking shifts, they see the roster.",
          shot: "s-whos-on",
          frame: "phone",
          steps: [
            "**You this week** shows the days you are rostered on.",
            "Each shift lists who is on it. Yours are outlined.",
          ],
          tip: "Supervisors do their own training on the **Training** tab, the same way volunteers do. A supervisor who needs to change the roster can be made a **Supervisor coordinator**.",
        },
        {
          title: "Coordinating from your phone",
          intro: "Most day-to-day jobs can be done in the **Satisfy Volunteers** app. Scan the code for your phone to get it, and sign in with the same email and password.",
          picture: "app-qr",
          body: [
            "If you do not volunteer yourself, the app opens on **Today**, with the **Roster** and **Volunteers** beside it. If you also volunteer, you keep the volunteer tabs and get an **Admin** tab instead of **Cover**.",
            "From there you can fill gaps, approve applications, record absences, run training sessions, plan harvests and send announcements.",
            "Set-up, email wording, reports and the **Outbox** stay on the website. **Admin on the website** at the bottom of Today takes you there.",
          ],
        },
      ],
    },
  ],

  help: {
    title: "Need a hand?",
    body: [
      "Ask the Global coordinator, who can also change anything under **Set-up**.",
      "Nothing you do in the admin is hidden: every email sent is in the **Outbox**, and every volunteer's page keeps their history.",
      "Ngā mihi nui for keeping Satisfy's volunteers on the road and in the warehouse.",
    ],
  },
};
